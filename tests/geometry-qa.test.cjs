const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const { data: states } = require("./astro-horizons.json");
const { data: axes } = require("./astro-axes.json");

const app = vm.createContext({});
for (const file of ["vendor/astronomy.browser.min.js", "astro.js", "model.js"]) {
  const filename = resolve(__dirname, "../app", file);
  vm.runInContext(readFileSync(filename, "utf8"), app, { filename });
}
const defaults = require("../app/LivelyProperties.json");
const cameras = [
  { tilt: 0, azimuth: 0, roll: 0 },
  { tilt: defaults.tilt.value, azimuth: defaults.azimuth.value, roll: defaults.roll.value },
  { tilt: 67, azimuth: 110, roll: -45 },
  { tilt: 62, azimuth: -155, roll: 45 }
];
const dot = ([x, y, z], [a, b, c]) => x * a + y * b + z * c;
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit = v => v.map(x => x / Math.hypot(...v));
const angle = (v, w) => Math.atan2(Math.hypot(...cross(v, w)), dot(v, w));
const deg = 180 / Math.PI;
const projected = (bodies, camera) => app.HelioModel.layout(bodies, { zoom: 100, ...camera }, 1920, 1080);

test("Поворот камеры сохраняет направление солнечного света и ориентацию поверхности", () => {
  for (const iso of Object.keys(axes)) {
    const bodies = app.HelioAstro.sample(Date.parse(iso));
    for (const camera of cameras) {
      const view = projected(bodies, camera);
      for (const { id, center, light, prime, east, pole } of view.planets) {
        const name = bodies[id].name;
        // Independent Sun-to-body vector in the JPL frame, plus SPICE/ERFA body axes.
        const sun = unit(states[iso][name].slice(0, 3)).map(x => -x);
        const x = axes[iso][name].slice(0, 3), z = axes[iso][name].slice(3);
        const ref = [x, cross(z, x), z].map(axis => dot(sun, axis));
        const actual = [prime, east, pole].map(axis => dot(light, axis));
        assert.ok(angle(ref, actual) * deg * 3600 < 22, name + " " + iso);
        assert.ok(Math.abs(Math.hypot(...light) - 1) < 1e-12);
        assert.ok(angle(center, light.map(v => -v)) < 1e-12);
        assert.ok(angle(cross(prime, east), pole) < 1e-12);
      }
    }
  }
});

test("Подсолнечная точка на Земле совпадает с расчётом JPL + ERFA при UT1 = UTC", t => {
  let maxLon = 0, maxLat = 0;
  for (const [iso, { Earth }] of Object.entries(axes)) {
    const sun = unit(states[iso].Earth.slice(0, 3)).map(x => -x);
    const x = Earth.slice(0, 3), z = Earth.slice(3);
    const lon = Math.atan2(dot(sun, cross(z, x)), dot(sun, x));
    const lat = Math.asin(dot(sun, z));
    const bodies = app.HelioAstro.sample(Date.parse(iso));
    for (const camera of cameras) {
      const { light, prime, east, pole } = projected(bodies, camera).planets[2];
      const dl = Math.atan2(dot(light, east), dot(light, prime)) - lon;
      const db = Math.asin(dot(light, pole)) - lat;
      maxLon = Math.max(maxLon, Math.abs(Math.atan2(Math.sin(dl), Math.cos(dl))) * deg * 3600);
      maxLat = Math.max(maxLat, Math.abs(db) * deg * 3600);
    }
  }
  assert.ok(maxLon < 2 && maxLat < 1);
  t.diagnostic("Максимум по долготе " + maxLon.toFixed(4) + "″, по широте " + maxLat.toFixed(4) + "″");
});
