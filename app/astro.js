/* Offline geometric ephemerides. See docs/astronomy.md for frames, time and error estimates. */
(function (root) {
  "use strict";

  const A = root.Astronomy;
  const names = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
  const minMs = Date.UTC(1900, 0, 1);
  const maxMs = Date.UTC(2101, 0, 1) - 1;
  const j2000 = Date.UTC(2000, 0, 1, 12);
  const rad = Math.PI / 180;

  // Epochs when TAI - UTC changed. Initial offset 10 s. See USNO tai-utc.dat.
  const offsets = [
    "1972-01", "1972-07", "1973-01", "1974-01", "1975-01", "1976-01",
    "1977-01", "1978-01", "1979-01", "1980-01", "1981-07", "1982-07",
    "1983-07", "1985-07", "1988-01", "1990-01", "1991-01", "1992-07",
    "1993-07", "1994-07", "1996-01", "1997-07", "1999-01", "2006-01",
    "2009-01", "2012-07", "2015-07", "2017-01"
  ].map(ym => Date.parse(ym + "-01T00:00:00Z"));

  function timeAt(utcMs) {
    // Numeric input to MakeTime is UT days from 2000-01-01 12:00. Use UTC as UT1.
    const t = A.MakeTime((utcMs - j2000) / 86400000);
    // Keep the historical ΔT model before 1972. For modern UTC, override TT
    // on this instance only, retaining the last known offset into the future.
    for (let i = offsets.length - 1; i >= 0; --i) {
      if (utcMs >= offsets[i]) {
        t.tt = t.ut + (32.184 + 10 + i) / 86400;
        break;
      }
    }
    return t;
  }

  // ICRF equatorial -> ecliptic J2000, matching JPL Horizons (IAU 1976).
  const obliquity = 84381.448 * rad / 3600;
  const c = Math.cos(obliquity), s = Math.sin(obliquity);
  function ecliptic(x, y, z) {
    return [x, c * y + s * z, c * z - s * y];
  }

  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0]];
  }

  function orientation(name, t) {
    let north, origin, angle;
    if (name === "Earth") {
      // True equator and equinox of date, expressed in the J2000 equatorial frame.
      // Astronomy Engine stores the transformed unit vectors as rot[0..2].
      const axes = A.Rotation_EQD_EQJ(t).rot;
      north = axes[2];
      origin = axes[0];
      angle = A.SiderealTime(t) * 15 * rad; // Greenwich apparent sidereal time
    } else {
      const axis = A.RotationAxis(name, t);
      const ra = axis.ra * 15 * rad;
      north = [axis.north.x, axis.north.y, axis.north.z];
      origin = [-Math.sin(ra), Math.cos(ra), 0]; // IAU ascending node
      angle = (axis.spin % 360) * rad; // W, signed for retrograde rotation
    }
    const tangent = cross(north, origin);
    const co = Math.cos(angle), si = Math.sin(angle);
    const pole = ecliptic(...north);
    const prime = ecliptic(...origin.map((x, i) => co * x + si * tangent[i]));
    return { north: pole, prime, east: cross(pole, prime) };
  }

  // UTC Unix milliseconds -> AU, AU/day and a right-handed (prime, east, north) frame.
  function sample(utcMs) {
    if (!Number.isFinite(utcMs) || utcMs < minMs || utcMs > maxMs) {
      throw new RangeError("HelioAstro expects UTC milliseconds in 1900–2100.");
    }
    const t = timeAt(utcMs);
    return names.map(name => {
      const { x, y, z, vx, vy, vz } = A.HelioState(name, t);
      return { name, p: ecliptic(x, y, z), v: ecliptic(vx, vy, vz), ...orientation(name, t) };
    });
  }

  root.HelioAstro = Object.freeze({ sample, minMs, maxMs, ttDays: utcMs => timeAt(utcMs).tt });
})(globalThis);
