# Terms of use and attribution

You may install the Helios scene on another computer, keep a backup copy and modify it for your own purposes. The wallpaper source code, utilities, shaders and procedural plasma and star fields were created for this project. When sharing the package, keep the accompanying credits, links and license texts for third-party materials. The rights holders of individual assets retain their rights.

## Astronomical calculations

[Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy/tree/v2.1.19) © 2019–2023 Don Cross is distributed under the MIT license. The original license text appears at the start of `app/vendor/astronomy.browser.min.js` in the source project, in `vendor/astronomy.browser.min.js` in the Lively package and within the standalone HTML page. Copies of the library or substantial portions of it must include the copyright notice and MIT license terms.

NASA/JPL Horizons supplied the reference coordinates. The orientation checks used NASA/JPL NAIF data and ERFA. The [astronomy documentation](docs/astronomy.md) lists the sources, versions, parameters and methods. These data serve to validate the visualization. The model is not intended for navigation.

## Planetary maps, wallpaper and demonstrations

The [map credits](app/assets/maps/CREDITS.md) list the contributors, work titles, source links and terms of use. The same directory contains the [CC BY 3.0 license text](app/assets/maps/CC-BY-3.0.txt). In the Lively package, both files are at the root of the archive. The HTML preview embeds their contents in the `credits` element.

- The maps of Mercury, Venus, Earth, Mars, Uranus and Neptune are based on materials from NASA, NOAA and the listed contributors. Follow the [NASA guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [NOAA terms](https://sos.noaa.gov/copyright/).
- [Merged Cassini and Juno global map of Jupiter](https://www.planetary.org/space-images/merged-cassini-and-juno) — NASA / JPL-Caltech / SSI / Southwest Research Institute / Malin Space Science Systems / Italian Space Agency (ASI) / Italian National Institute for Astrophysics (INAF) / JIRAM / Björn Jónsson. Published by The Planetary Society, Bruce Murray Space Image Library. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- [Saturn](https://github.com/CelestiaProject/CelestiaContent/blob/b361bb6d993a48a6e3cbe0284c71585d8de9e5f9/textures/hires/saturn.jpg) — NASA/JPL-Caltech/Björn Jónsson. Processing and color correction © 2019 Askaniy Anpilogov. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

These credits also apply to the static background, thumbnail, Windows theme, PNG images and video. Helios projects the maps onto 3D bodies and applies filtering, color processing, lighting, shadows and atmospheric effects. It renders the rings separately. When sharing individual frames or videos separately, include the map credits and terms of use.

The names of organizations and contributors identify the sources of the materials. Their inclusion does not imply that they participated in development or endorsed the wallpaper.

## Windows components

The installer and portable app include `Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll` and `WebView2Loader.dll` from [Microsoft.Web.WebView2 1.0.4443.33](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33). The Microsoft license and attribution notices accompany these files in `WebView2-LICENSE.txt` and `WebView2-NOTICE.txt`. The player’s `site` directory contains the map licenses. If WebView2 Evergreen Runtime is missing from the system, install it separately.

## Software installed separately

Windows, WebView2 and Lively Wallpaper are available from their respective developers. The package does not include their installers. The [verification report](docs/verification.md) lists the tools used for building, scientific validation and testing. Running the packaged wallpaper in Lively requires none of those tools.
