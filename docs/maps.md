# Surface and atmosphere maps

Helios uses the selected time to position and rotate the planets. The textures come from 3D models and images taken in different years. Earth’s daytime map shows July 2004, the nighttime lights are from 2016, and the clouds come from the 2002 Blue Marble series. Helios does not simulate seasonal changes in vegetation, snow cover or weather.

The ten original JPEGs total 3,427,715 bytes. The standalone build embeds the images in `resources.js` so the wallpaper can run offline. The [map credits](../app/assets/maps/CREDITS.md) list the sources, authors, NASA and NOAA usage terms, and links to the original files. The [CC BY 3.0 license](../app/assets/maps/CC-BY-3.0.txt) covers the Jupiter and Saturn maps.

## Orientation

Each map uses a 2∶1 equirectangular projection with north at the top and east longitude increasing to the right. For longitude λ and latitude φ in degrees, the texture coordinates are `u = (λ / 360 + u₀) mod 1` and `v = 0.5 − φ / 180`. The offset `u₀` locates the prime meridian in each image. The horizontal coordinate wraps at the map seam. The vertical coordinate is clamped at the poles.

| Planet | Source resolution | u₀ | Map features |
|---|---:|---:|---|
| Mercury | 2048 × 1024 | 0.5 | MESSENGER mosaic PIA15063. NASA’s catalog places the center at 0° longitude. Lighting varies across parts of the polar regions, and there are small gaps in coverage. |
| Venus | 1440 × 720 | 0.5 | Bright clouds from NASA VTAD’s 3D model obscure the surface. |
| Earth | 3 layers at 2048 × 1024 each | 0.5 | Greenwich lies at the center. The daytime map shows land, topography and oceans. Pixel brightness in the other two layers determines cloud density and the intensity of nighttime lights. |
| Mars | 2048 × 1024 | 0 | The edges are at 0° longitude and the center is at 180°. Olympus Mons, at 226.2° E and 18.65° N, falls near pixel (1286, 405). |
| Jupiter | 2400 × 1200 | 0.5 | Cassini supplied the cloud bands and Juno the polar regions. The center of the Great Red Spot lies near pixel (2038, 749) in this mosaic. |
| Saturn | 4096 × 2048 | 0.5 | The map shows the cloud belts. Helios calculates the rings and their shadows separately. |
| Uranus | 1024 × 512 | 0.5 | Faint cloud bands from the NASA VTAD model. |
| Neptune | 1024 × 512 | 0.5 | Cloud belts and a dark vortex in the southern hemisphere from the NASA VTAD model. |

Pixel coordinates are measured from the upper left of each original JPEG. The positions of major landforms establish the longitude offset for Mars. On Venus and the four giant planets, the alignment of cloud features with the prime meridian is illustrative. Each model rotates according to the [astronomical calculations](astronomy.md), but winds shift actual atmospheric features. The drift of Earth’s clouds in the wallpaper is also illustrative.

## Verification

Run the basic checks from the project root with Node.js 20 or later. They require no additional packages or network access.

```sh
node --test tests/maps.test.cjs
```

The tests check the file list, JPEG headers, dimensions, SHA-256 checksums, attribution and full text of the CC BY 3.0 license. If `app/resources.js` exists, the tests also compare the embedded images with the original JPEGs.

For pixel-level checks, use Python with Pillow. The script decodes each map, checks its EXIF orientation and measures the brightness change across the seam between the rightmost and leftmost columns. On Earth it checks the positions of the Sahara, the Pacific Ocean, Antarctica and the lights of Moscow, Paris, Tokyo, New York, Buenos Aires and Cairo. It also checks the contrast between Syrtis Major and Hellas on Mars and the location of Jupiter’s Great Red Spot.

```sh
python tools/maps_verify.py --pixels
```

The optional command below contacts the source servers and compares the ten local maps with the published files byte for byte. It uses only the Python standard library. The providers may replace or re-encode images over time.

```sh
python tools/maps_verify.py --sources
```

Both commands are read-only. You can run the wallpaper without running any checks.
