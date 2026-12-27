const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { data: states } = require("./astro-horizons.json");
const { data: axes } = require("./astro-axes.json");

const names = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
const start = Date.parse("2026-12-27T16:00:00Z");
const day = 86400000;
const auKm = 149597870.7;

// Same two classic scripts as the wallpaper. No network, module loader or renderer.
const context = vm.createContext({});
for (const script of ["vendor/astronomy.browser.min.js", "astro.js"]) {
  const filename = path.resolve(__dirname, "../app", script);
  vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
}
const { sample, minMs, maxMs } = context.HelioAstro;
const dot = ([x, y, z], [a, b, c]) => x * a + y * b + z * c;
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const norm = v => Math.hypot(...v);
const delta = (a, b) => norm(a.map((x, i) => x - b[i]));
const arcsec = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b)) * 648000 / Math.PI;

const dates = ["2026-12-27T16:00:00Z", "2027-01-27T16:00:00Z", "2027-04-27T16:00:00Z"];
function report(t, records) {
  const rows = [...names, ...dates, "All"];
  for (const row of rows) {
    const subset = records.filter(r => row === "All" || r.iso === row || r.name === row);
    const metrics = ["arcsec", "radialPct", "km", "mps"].map(key => {
      const max = subset.reduce((best, r) => best[key] < r[key] ? r : best);
      const when = row === max.iso ? max.name : max.iso;
      return key + "=" + max[key].toPrecision(7) + " (" + when + ")";
    });
    t.diagnostic(row + " " + metrics.join(", "));
  }
}

test("UTC range, deterministic output, independent samples", () => {
  assert.equal(minMs, Date.parse("1900-01-01T00:00:00Z"));
  assert.equal(maxMs, Date.parse("2100-12-31T23:59:59.999Z"));
  for (const t of [NaN, Infinity, -Infinity, null, "2026", minMs - 1, maxMs + 1]) {
    assert.throws(() => sample(t), { name: "RangeError" });
  }
  const once = sample(start);
  assert.deepEqual(Array.from(once, s => s.name), names);
  sample(maxMs);
  sample(minMs);
  assert.deepEqual(sample(start), once);
  once[2].p[0] = NaN;
  once[2].north[2] = NaN;
  assert.ok(Number.isFinite(sample(start)[2].p[0]));
  assert.ok(Number.isFinite(sample(start)[2].north[2]));
});

test("geometric heliocentric position and velocity against NASA/JPL Horizons", t => {
  assert.equal(Object.keys(states).length, 18);
  const records = [];
  for (const date of dates) assert.ok(states[date]);
  for (const [iso, expected] of Object.entries(states)) {
    for (const { name, p, v } of sample(Date.parse(iso))) {
      const pos = expected[name].slice(0, 3);
      const vel = expected[name].slice(3);
      const a = arcsec(p, pos);
      const d = 100 * Math.abs(norm(p) / norm(pos) - 1);
      const speed = delta(v, vel) * auKm * 1000 / 86400;
      const km = delta(p, pos) * auKm;
      assert.ok(a < 22 && d < 0.006 && speed < 10 && km < 405000, [iso, name, a, d, speed, km].join(" "));
      records.push({ iso, name, arcsec: a, radialPct: d, km, mps: speed });
    }
  }
  assert.equal(records.length, 144);
  report(t, records);
});

test("prime meridian and pole against NAIF SPICE and ERFA (UT1 = UTC)", t => {
  assert.equal(Object.keys(axes).length, 16);
  let poleError = 0, primeError = 0;
  for (const [iso, expected] of Object.entries(axes)) {
    for (const { name, prime, north } of sample(Date.parse(iso))) {
      const p = arcsec(prime, expected[name].slice(0, 3));
      const n = arcsec(north, expected[name].slice(3));
      assert.ok(p < 0.1 && n < 0.1, [iso, name, p, n].join(" "));
      poleError = Math.max(n, poleError);
      primeError = Math.max(p, primeError);
    }
  }
  t.diagnostic("Max errors, 128 frames: " + poleError.toFixed(5) + " arcsec pole, " +
    primeError.toFixed(5) + " arcsec prime meridian");
});

test("finite states and right-handed orthonormal frames across the interval", () => {
  const times = [minMs, maxMs, start, start + 0.25];
  for (let year = 1900; year <= 2100; ++year) times.push(Date.UTC(year, year % 12, 12, 9));
  for (const time of times) {
    for (const { p, v, prime, east, north } of sample(time)) {
      for (const vector of [p, v, prime, east, north]) {
        assert.equal(vector.length, 3);
        assert.ok(vector.every(Number.isFinite));
      }
      for (const unit of [prime, east, north]) assert.ok(Math.abs(norm(unit) - 1) < 1e-12);
      assert.ok(delta(cross(north, prime), east) < 1e-12);
      assert.ok(delta(cross(prime, east), north) < 1e-12);
      assert.ok(dot(cross(p, v), [0, 0, 1]) > 0);
    }
  }
});

test("velocity agrees with a time difference and Venus and Uranus spin backwards", () => {
  const ratesDegPerDay = [6.1385, -1.48137, 360.9856, 350.892, 870.536, 810.794, -501.1601, 541.1398];
  const dt = 60000;
  const before = sample(start - dt), after = sample(start + dt);
  for (const [i, body] of sample(start).entries()) {
    const v = after[i].p.map((x, j) => (x - before[i].p[j]) * day / (2 * dt));
    const rate = Math.asin(dot(after[i].prime, body.east)) * 180 / Math.PI * day / dt;
    assert.ok(delta(v, body.v) / norm(body.v) < 1e-7, body.name);
    assert.ok(Math.abs(rate - ratesDegPerDay[i]) < 0.002, body.name);
  }
});

test("TT advances two seconds between adjacent UTC stamps around the 2016 leap second", () => {
  const a = sample(Date.parse("2016-12-31T23:59:59Z"))[2];
  const b = sample(Date.parse("2017-01-01T00:00:00Z"))[2];
  const elapsed = delta(a.p, b.p) * 86400 / norm(a.v);
  assert.ok(Math.abs(elapsed - 2) < 1e-5);
});
