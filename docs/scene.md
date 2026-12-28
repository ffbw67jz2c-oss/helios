# From coordinates to the screen

## Geometry

The [astronomy module](astronomy.md) returns a position vector `p` in astronomical units. X, Y and Z form a right-handed coordinate system. All planets and orbit samples use the same transformation, `display(p) = p × R(|p|) / |p|`. The origin maps to itself. The positive scale factor preserves direction, the side of the ecliptic, the plane of each osculating orbit and the ordering of distances.

`R` uses monotone piecewise cubic Hermite interpolation. At each interior knot, the derivative equals the harmonic mean of the two adjacent secant slopes. At each endpoint, it equals the slope of the nearest secant. Beyond the final knot, the function continues linearly.

| Distance (au) | 0 | 0.24 | 0.387 | 0.723 | 1 | 1.524 | 2.77 | 5.203 | 9.54 | 19.19 | 30.07 | 42 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Scene radius | 0 | 244 | 291 | 381 | 462 | 552 | 624 | 720 | 844 | 976 | 1,095 | 1,190 |

At 30.07 au, Neptune appears about 2.37 times as far from the Sun in the scene plane as Earth at 1 au. Camera tilt can shorten the projected distance further. The image uses separate scales for body sizes and orbital distances, so neither can be measured directly from the image.

The base radii of the Sun and the eight planets, in order from Mercury to Neptune, are 124, 24, 35, 44, 29, 92, 70, 48 and 46 scene units. As planets approach one another on screen, Helios shrinks their disks while keeping their centers at the calculated positions. When the line of sight to Saturn lies close to the ring plane, the rings appear edge-on.

## Camera and orbit lines

The orthographic camera points +X to the right, +Y up and +Z toward the viewer at zero rotation. The `camera` function derives the right and up vectors from azimuth and tilt, then applies roll in the image plane. The cross product of those vectors gives the third axis. Y changes sign only when converting coordinates to HTML pixels measured from the top edge.

Both axes use the same scale. The Sun sits at the center of the physical drawing buffer. Margins leave room for desktop icons and the taskbar. Windows controls the actual icon positions.

The thin lines represent instantaneous osculating orbits. From each planet’s current `p` and `v`, Helios derives specific angular momentum `h = p × v` and the eccentricity vector `e = (v × h) / μ − p / |p|`. Here `μ` is the combined gravitational parameter of the Sun and planet. Along a unit direction `u` in the orbital plane, the radius is `|h|² / (μ × (1 + e · u))`.

The first of 384 samples coincides with the planet’s current position. Orbit lines update when the view changes or more than an hour of model time has passed. They illustrate a local two-body approximation with limited predictive value over many years. Helios always computes the planet positions separately from the ephemerides.

## Light and materials

The planets are analytic 3D ellipsoids. A shader intersects each camera ray with the surface and computes illumination from the ellipsoid normal and the direction toward the center of the Sun. Faint fill light reveals detail on the night side. Helios omits inverse-square attenuation so the outer planets remain visible in the wide view.

Planet axes and centers come from the same calculations. Earth’s texture uses geodetic latitude derived from the surface normal. An ocean mask controls reflections, clouds drift relative to the ground, and city lights fade on the sunlit side.

Saturn’s rings lie in the plane perpendicular to its north pole. The renderer accounts for the disk hiding parts of the rings, the planet casting a shadow on them and the rings casting shadows on the clouds. It reduces contrast in ring density variations narrower than one pixel.

The Sun has its own coordinate frame based on the [IAU rotation model](https://doi.org/10.1007/s10569-017-9805-5). The shader moves a multiscale field across the sphere and blends two texture projections near the poles. Plasma, eruptions, the outer glow, clouds, stars, dust and elongated rocks are artistic effects. They carry no live solar activity, weather or minor-body catalog data. The [surface maps](maps.md) come from different years.

## Timing and background operation

- **Now** reads the absolute clock on every frame. Whenever the whole second changes, Helios samples the system at the current millisecond. It forces an update after a pause or a return from fast forward. The operating system’s clock and settings stay untouched.
- **Fast forward** derives elapsed model days from a monotonic clock starting at the button press. Helios recomputes the state on every frame and discards simulated time at the end of the session.
- Lively sends playback changes through `livelyWallpaperPlaybackChanged`. Helios also checks document visibility. During a pause it cancels frame requests and keeps textures in memory for a quick restart. After a WebGL context loss it rebuilds shaders and textures.

## Rendering cost

The GPU caches the background, the outer halo and intermediate planet images. Those planet images refresh when the calculation time or view changes. At high quality, instancing and a point draw render 1,420 rocks and 54,000 dust particles in two draw calls. Balanced uses 720 rocks and 29,000 particles. Eco uses 290 rocks and 10,000 particles.

Each rock mesh has 42 shared vertices and 80 triangles. Every 4,096 seconds, Helios recomputes the starting angles for dust and rocks in double precision. The shader receives only the time within that interval. This preserves subsecond precision over months of continuous operation. The astronomy calculations use an independent clock.

High quality accounts for Windows display scaling and targets native resolution, subject to a limit of 8,847,360 pixels and the GPU’s maximum texture size. Balanced and Eco multiply each buffer dimension by 0.84 and 0.63 respectively. Windows draws desktop icons and the taskbar. The frame rate limit is independent of quality.

## Regenerate the procedural textures

The source tree already contains the generated PNGs. To regenerate the fields on Linux, run these commands from the project root.

```sh
g++ -std=c++17 -O3 -fopenmp tools/fields.cpp -lz -o fields
./fields
python tools/build.py
```
