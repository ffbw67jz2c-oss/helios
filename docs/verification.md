# Helios verification results

December 27, 2026

The distribution includes the standalone Windows 11 x64 app and installer, Lively web wallpapers, an offline preview, a static Windows theme, a fallback image, source code, measurement tools and instructions. Select a planet and a date in the interactive report to reproduce the NASA/JPL Horizons comparison offline. Current source builds include `Helios-Report.en.html` in English and `Helios-Report.html` in Russian. The original 1.2.0 download includes the Russian report only.

**Test environment.** Debian 13 on an AMD EPYC 9V45 with a limit of four logical cores and 16 GiB RAM. SwiftShader rendered the scene in software. Testing on a physical Windows 11 PC with a discrete graphics card remains pending.

## Version 1.2 and language switching

- Both C# applications compiled for Windows 11 x64 and .NET Framework 4.8. Checks confirmed PE32+ GUI format, .NET metadata and a byte-for-byte match between the embedded payload and the portable ZIP. We tested extraction twice under Mono in an isolated directory. Archive handling, paths and form scaling were tested with fixtures and a virtual display.
- Chromium tests with `ru-RU`, `en-US` and `de-DE` covered automatic language selection, switching between RU and EN, persistence, date formatting and messages for dates outside the ephemeris range. We compared planet coordinates before and after switching languages at the same UTC instant. Mono tests covered the installer and menu languages at 100–200% display scaling.
- Chromium tests covered opening and closing the panel with the mouse, moving it to the other side, adjusting tilt in steps, changing brightness, toggling labels, selecting the frame rate, restarting with Lively properties reapplied and resetting the settings. A [separate test of communication between the two windows](native-checks.json) used a WebView2 mock. It covered two launches, 20 edits and 18 combinations of language, panel size and tab. Changes persist when storage is available. Fast forward is always off at startup.
- PowerShell passed 32 checks of window logic against simulated desktop layouts. Mono and Xvfb ran 77 checks of forms and the event loop with simulated WebView2, Win32 calls, shortcuts and system events. These covered gear placement at 100–200% scaling, opening settings from the tray icon, pausing and restarting.
- Direct integration with Explorer, startup at sign-in and WebView2 availability on a target Windows PC remain unverified. Placing the wallpaper behind icons depends on the Windows shell version. The performance profile below covers the Linux test system. The MP4 shows the web panel with controlled timestamps and a simulated pointer. See the [desktop guide](desktop.md) for installation.

## Astronomy

Helios bundles Astronomy Engine 2.1.19. It calculates all eight planet states for the same instant and supports January 1, 1900 through December 31, 2100, inclusive. The installation date, location and previous runtime have no effect on the result. In **Now** mode, each calculation reads the current system time.

The comparison used 144 geometric state vectors from NASA/JPL Horizons at 18 dates, relative to the Sun’s center (`500@10`). It used the J2000 ecliptic, the ICRF reference system, astronomical units and days. We compared the vectors before applying any display scaling. The maxima occurred on different planets and dates.

| Metric | Maximum in sample | Planet |
|---|---:|---|
| Angular separation of Sun-to-planet directions | 21.536″ ≈ 0.00598° | Mercury |
| Relative distance error | 0.005439% | Mercury |
| Magnitude of position vector difference | About 404,324 km | Neptune |
| Magnitude of velocity vector difference | 9.569 m/s | Mercury |
| North pole angular separation | 0.07432″ | Earth |
| Prime meridian angular separation | 0.05986″ | Jupiter |

Rotation tests covered 128 orientations on 16 dates. The SPICE and ERFA comparisons used the same UT1 ≈ UTC approximation. For Earth’s subsolar point, the largest differences from an independent JPL and ERFA calculation were 1.8632″ in longitude and 0.8732″ in latitude.

These sample values do not bound the error over the full date range. The one-second update interval describes when Helios samples the coordinates. The accuracy of the coordinates depends on the method and date. For future years, Helios uses the last known TAI − UTC offset. Update the table in `app/astro.js` when a new leap second is announced. See the [ephemeris notes](astronomy.md) for the update procedure, time assumptions and per-planet data.

**Display scaling.** Each position vector starts at the Sun. A monotonic function compresses its length while preserving its direction. In the system plane, 1 au maps to 462 scene units and 30.07 au maps to 1,095. The renderer enlarges the disks separately and shrinks them during close approaches without moving their centers. See the [scene description](scene.md).

## Calendar, graphics and runtime behavior

Node.js and Chromium tests supplied simulated instants inside those processes. The system clock and time zone stayed unchanged. Playwright served the ZIP contents and standalone HTML through an intercepted test HTTPS address. The Chromium policy on this system restricted direct `file://` access. Tests checked offline operation by monitoring for external requests. Opening the local HTML by double-clicking in Windows remains unverified.

| Area | Test and result |
|---|---|
| Automated tests | All 27 Node.js tests passed. They covered positions, velocities, orientations, rotation signs, time, projection, local maps and redistribution terms. |
| Browser | The [Chromium results](browser-tests.json) list 21 groups of passing checks on the same build packaged for Lively. |
| Calendar | Tests covered December 27 and 28, 2026, January 27, April 27, June 27 and December 27, 2027, midnight and New Year transitions, February 29, 2028 and the non-leap year 2100. |
| Startup and interruptions | The first resumed frame used the current UTC instant after restart, pause and a simulated gap of several years. Tests also covered moving the input clock backward, leaving and reentering the supported date range and restoring a lost WebGL context. |
| Time zones | Positions and axes matched across six time zones in Node.js. Browser tests covered Kathmandu, Kiritimati and New York, both daylight saving transitions and changing the time zone in an open tab. |
| Fast forward | Tests covered a day or week per second, visible date, time and rate, and the **Now** button. Restarting restored 1:1 time. The standalone preview saved its display settings separately. |
| Camera and lighting | Tests checked the right-handed coordinate system, light direction and Earth orientation across four camera views, the alignment of orbit starting points with planet centers, and velocity direction. |
| Display size | All disks and rings fit in 12,060 combinations of 804 dates, five resolutions and three sets of camera angles. At 125% UI scaling, a 2048 × 1152 window mapped to a 2560 × 1440 buffer. |
| Close approaches | At the default view and 2560 × 1440, 3,653 daily checks starting December 27, 2026 found a minimum gap of 6.69 pixels between planetary disks. The smallest planet radius was 8.43 pixels. This sample excludes ring width. |
| Frame rate | Simulated refresh signals at 60, 120 and 144 Hz produced exactly 30 or 60 render calls per test second at the respective limits. Actual throughput on the test system is reported below. |
| Long sessions | Tests compared frames 1/30 and 1/60 second apart at simulated uptimes of up to five years. A particle timer precision issue was fixed. Repeated renders at the same instant matched, and moving dust changed the pixels. The tests advanced input values to simulate elapsed years. |

The 2560 × 1440 WebGL frame and fallback JPEG were captured in **Now** mode on December 27, 2026 at 16:42:37 UTC. Visual checks covered the unobstructed scene, Russian labels, settings, solar surface, lighting, textures, rings and close approaches. Pixel comparisons across consecutive frames checked the star field. Plasma, particles, stars and clouds are artistic effects. The surface maps span different years. Mercury’s mosaic has small gaps near the poles. See the [map notes](maps.md).

The silent settings demo contains 651 frames at 1600 × 900 and 30 fps, lasting 21.7 seconds. A test pointer and controlled clock demonstrate changes to the camera, brightness and time mode. The app renders each frame dynamically. The recording’s frame rate gives no indication of system performance.

## Measured resource use

Chromium 156.0.8078.79 used ANGLE with the SwiftShader software Vulkan implementation. The test system had no dedicated GPU, so the CPU rendered the scene. We measured a 2560 × 1440 window after warm-up. Each run included the entire test process tree, including Chromium, its graphics process and the Playwright driver. The [full log](profile-linux.json) contains settings, frame counts, durations and peak memory samples.

| Quality and fps limit | Buffer size | Frames | Duration (s) | Render calls/s | CPU cores | PSS (MiB) |
|---|---:|---:|---:|---:|---:|---:|
| High, 30 | 2560 × 1440 | 261 | 20.79 | 12.55 | 3.951 | 1067.5 |
| High, 60 | 2560 × 1440 | 268 | 20.74 | 12.92 | 3.950 | 1065.2 |
| Balanced, 30 | 2150 × 1210 | 342 | 20.76 | 16.48 | 3.939 | 1022.3 |
| Eco, 30 | 1613 × 907 | 524 | 20.74 | 25.26 | 3.970 | 998.5 |
| Paused | 1613 × 907 | 0 | 20.53 | 0.00 | 0.014 | 967.8 |

CPU use is expressed in logical core equivalents. For example, 3.95 represents 395% of one core under a four-core limit. Proportional set size (PSS) counts each process’s share of shared memory pages. The test counted render calls. The physical display refresh rate was outside the measurement scope. Pausing leaves textures in memory. Hardware acceleration, GPU load and video memory use on a Windows PC remain unknown.

## Windows and portability

We checked the [official Lively format](https://github.com/rocksdanister/lively/wiki/Lively-Wallpaper-File), the [player source](https://github.com/rocksdanister/lively/tree/bbffe033a85e5b4b6f65e127bd01efef72ffa703/src/Lively/Lively.Player.WebView2), the JSON settings schema and handling of buttons, pause and resume. The alternative free player is Lively Wallpaper 2.2.1.0 with WebView2. Browser tests simulated host messages.

- PowerShell 7.4.19 on Linux passed 67 checks with fixtures, including simulated Lively registration, recording previous settings, declining screen capture, calculating resource use and exporting CSV. PSScriptAnalyzer 1.24.0 reported no Windows PowerShell 5.1 compatibility issues. These checks run without starting Lively or changing Windows personalization settings.
- An independent CAB reader using libarchive verified `Helios.deskthemepack`. It contains a theme with a standard Windows style and one JPEG identical to `fallback.jpg`. Color application depends on the Windows version and settings.
- `tests/release_check.py` and `tests/guide_check.py` verify nested ZIP archives, checksums, links, original and embedded image equality, all report dates and layout at widths from 320 to 1366 pixels. The source project’s `README.md` contains the build instructions.

**Pending on Windows.** Verify Lively import, startup at sign-in, access to the taskbar and icons, icon legibility, host settings persistence, sleep and resume, full-screen gameplay, theme restoration and resource use. The [Windows guide](windows.md) covers these steps. The `windows` directory contains optional helpers for recording settings, restoring the desktop, measuring resource use and taking a local screenshot. They require no administrator rights. Users apply and restore themes manually in Windows settings.

## Tools and data sources

| Area | Tools |
|---|---|
| Windows app 1.2 | C# 7.3, WinForms, Win32, WebView2 SDK 1.0.4443.33, .NET Framework 4.8, NuGet, PowerShell 7.4.19, Roslyn 4.9, Mono, Xvfb, ImageMagick. |
| Scene | JavaScript, HTML, CSS, WebGL 2, GLSL ES 3.00, C++17, GNU g++ 14.2, OpenMP and zlib. Maps from NASA, NOAA, The Planetary Society and CelestiaContent. [Credits and licenses](../app/assets/maps/CREDITS.md). |
| Astronomy | Astronomy Engine 2.1.19, NASA/JPL Horizons API, NAIF SPICE, `pck00011.tpc`, `naif0012.tls`, SpiceyPy 8.4.0, pyerfa 2.0.1.5, NumPy, USNO offset table and IERS bulletin. |
| Build, profiling and tests | Python 3.12.14, zipfile, hashlib, libarchive, jsonschema, Node.js 24.22.3, npm, Playwright 1.62, Chromium, ANGLE SwiftShader, psutil 7.2.2, Pillow 13 for pixel inspection, PowerShell, PSScriptAnalyzer, FFmpeg and ffprobe 7.1.5, libx264. |

The portable archive excludes Windows, Lively and the WebView2 runtime installer. The standalone app requires WebView2, .NET Framework 4.8 and WebGL 2. The Lively package runs separately. During playback, Helios needs no scientific service accounts and sends no requests to NASA.
