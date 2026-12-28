# How Helios calculates planet positions

Each call to `HelioAstro.sample(utcMs)` computes all eight planets’ positions and spin axes locally for the requested instant. To jump one month or four months ahead, pass the new date. The calculation skips the intervening days.

The **supported range** runs from `1900-01-01T00:00:00.000Z` through `2100-12-31T23:59:59.999Z`, inclusive. The API limits `minMs` and `maxMs` are −2,208,988,800,000 and 4,133,980,799,999 milliseconds since the Unix epoch. Invalid or out-of-range input raises a `RangeError`. You can explore other dates without changing the system clock.

## Coordinates and rotation

- The origin is the center of the Sun. The X axis aligns with the ICRF X axis, the XY plane coincides with the J2000 ecliptic and Z points toward its north pole. The conversion from equatorial coordinates uses the same obliquity as JPL Horizons, 84,381.448″.
- Helios calls `HelioState` from [Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy/tree/v2.1.19/source/js), which uses truncated VSOP87 series. The vector `p` gives the geometric position of the planet’s center in astronomical units (au), and `v` gives its velocity in au per day. One au equals 149,597,870.7 km. These values exclude light-time and aberration corrections and are independent of display scaling.
- For Earth, `SiderealTime` gives Greenwich apparent sidereal time. The `Rotation_EQD_EQJ` transformation accounts for precession and nutation. The prime meridian passes through Greenwich.
- For the other planets, `RotationAxis` gives the north pole direction and rotation angle W according to the [IAU WGCCRE 2015 model](https://doi.org/10.1007/s10569-017-9805-5). Helios measures W from the ascending node of the planet’s equator. Venus and Uranus rotate in the retrograde direction. For gas giants, this conventional longitude system excludes atmospheric winds and individual cloud motions.
- The unit vectors `prime`, `east` and `north` form a right-handed basis. The first points to the intersection of the prime meridian and the equator, the second equals `north × prime`, and the third points to the north pole. Retrograde rotation preserves the model’s definition of the north pole.

## Time scales and accuracy

The input is a UTC timestamp in milliseconds. Time zones and daylight saving time have no effect on the calculation. For dates before 1972, Helios approximates the input as UT1 and uses the [Espenak and Meeus polynomials for ΔT](https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html). Dates before the introduction of UTC use Universal Time.

From 1972 onward, Helios computes Terrestrial Time as `TT = UTC + (TAI − UTC) + 32.184 s` using offsets from the [US Naval Observatory table](https://maia.usno.navy.mil/ser7/tai-utc.dat). For the three test dates in December 2026, January 2027 and April 2027, the total correction is 69.184 s. [IERS Bulletin C 72](https://hpiers.obspm.fr/iers/bul/bulc/bulletinc.72) specifies that no leap second is scheduled for the end of 2026. JavaScript time has no distinct timestamp for 23:59:60.

For future dates, Helios uses the last known TAI − UTC offset of 37 s. Update the `offsets` table in `app/astro.js` when a new leap second is announced. The model ignores the millisecond-scale difference between TT and Barycentric Dynamical Time (TDB). It computes Earth’s rotation with UT1 ≈ UTC and neglects polar motion. A 0.9 s difference between UT1 and UTC shifts the Greenwich meridian by about 13.5″. Assess this source of uncertainty separately from the numerical error of the algorithm.

## Comparison with NASA/JPL Horizons

On December 27, 2026, we retrieved 144 state vectors for eight planets at 18 dates, including the limits of the supported range. We used the [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) and [JPL’s reference frame documentation](https://ssd.jpl.nasa.gov/horizons/manual.html). The requests specify planetary centers 199, 299, 399, 499, 599, 699, 799 and 899 relative to the center of the Sun, `500@10`. The [reference data](../tests/astro-horizons.json) record the query parameters and the JPL ephemeris used for each body. Horizons interprets UT timestamps before 1962 as UT1 and later ones as UTC.

Each column reports its own maximum. The angle is the separation between the two directions from the Sun to the planet. Relative distance error is `100 × |‖p‖ / ‖p_JPL‖ − 1|`. Position and velocity errors are the magnitudes of the differences between the corresponding three-dimensional vectors. Dates use YYYY-MM-DD.

| Planet | Angle (″) and date | Distance error (%) and date | Position error (km) and date | Velocity error (m/s) and date |
|---|---:|---:|---:|---:|
| Mercury | 21.536 · 2027-01-27 | 0.005439 · 2027-04-27 | 5,242 · 2027-01-27 | 9.569 · 2050-06-01 |
| Venus | 7.066 · 2026-12-27 | 0.001126 · 2026-09-23 | 3,705 · 1949-11-06 | 1.452 · 2099-12-31 |
| Earth | 1.728 · 2026-06-21 | 0.001404 · 2000-01-01 | 2,178 · 2000-01-01 | 1.485 · 2024-04-08 |
| Mars | 4.626 · 2004-02-29 | 0.001303 · 2026-03-20 | 5,368 · 2004-02-29 | 0.694 · 2027-01-27 |
| Jupiter | 8.510 · 1949-11-06 | 0.003160 · 1949-11-06 | 39,596 · 1949-11-06 | 2.668 · 1900-01-01 |
| Saturn | 19.077 · 1949-11-06 | 0.004364 · 2024-04-08 | 130,587 · 1949-11-06 | 2.062 · 2026-09-23 |
| Uranus | 16.195 · 1949-11-06 | 0.002457 · 1900-01-01 | 222,816 · 1949-11-06 | 1.367 · 2030-07-24 |
| Neptune | 18.009 · 2016-12-31 | 0.003563 · 2099-12-31 | 404,324 · 2016-12-31 | 1.947 · 2000-01-01 |
| **All planets** | **21.536 · 2027-01-27** | **0.005439 · 2027-04-27** | **404,324 · 2016-12-31** | **9.569 · 2050-06-01** |

The next table gives the largest differences across all eight planets at 16:00 UTC on each of three dates.

| Date | Angle (″) | Distance error (%) | Position error (km) | Velocity error (m/s) |
|---|---:|---:|---:|---:|
| 2026-12-27 | 14.880 | 0.001941 | 333,900 | 5.951 |
| 2027-01-27 | 21.536 | 0.001941 | 333,129 | 7.525 |
| 2027-04-27 | 17.035 | 0.005439 | 330,368 | 8.260 |

The largest angular difference in the sample was under 0.006°. At Neptune’s distance, even a small angular difference can correspond to hundreds of thousands of kilometers. These sample maxima apply to the dates tested. Errors may be larger at other times. Helios is designed for visualization. Use specialized ephemerides for navigation or precise observation scheduling.

## Independent rotation checks

We compared 128 pairs of north pole and prime meridian directions across 16 dates from 1972 onward. For seven planets, we used [NAIF SPICE](https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/frames.html) with the `IAU_<planet> → ECLIPJ2000` transform and kernels [pck00011.tpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc) and [naif0012.tls](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls). For Earth, we used [ERFA’s c2t06a](https://github.com/liberfa/erfa/blob/master/src/c2t06a.c) with the same UT1 = UTC approximation and zero polar motion.

The largest pole difference was 0.07432″ for Earth on 2026-03-20. The largest prime meridian difference was 0.05986″ for Jupiter on 2024-04-08. The included [reference vectors](../tests/astro-axes.json) allow offline comparison.

## Reproduce the checks

From the project root, run the following command with Node.js 20 or later. The tests run offline without installing dependencies or changing the system clock.

```sh
node --test tests/astro.test.cjs
```

The report lists the maxima with exact timestamps. Tests also cover range limits, basis orientation, rotation signs, the derivative of position and the 2016 leap second transition.

**Refreshing the reference data requires internet access and replaces the reference JSON files.** Run the commands in a separate copy to compare the results. This example uses PowerShell and Python 3.12.

```powershell
py -3.12 -m venv .venv-astro
.\.venv-astro\Scripts\python.exe tools\astro_reference.py
.\.venv-astro\Scripts\python.exe -m pip install spiceypy==8.4.0 pyerfa==2.0.1.5
.\.venv-astro\Scripts\python.exe tools\astro_reference.py --axes
node --test tests/astro.test.cjs
```

The first Python run requests one planet at a time. The `--axes` run verifies the SHA-256 hashes of both NAIF kernels and uses them in a temporary directory. JPL ephemeris versions may change over time. Use the bundled reference files to reproduce the original comparison.

The wallpaper includes the unmodified `app/vendor/astronomy.browser.min.js` file from `astronomy-engine@2.1.19` with its MIT license at the top. Its SHA-256 hash is `f41139a87941ea017ab902b954c9389fa27ea72083d7fab4971756d7769d14e6`. The wallpaper runs without Python or the test data.
