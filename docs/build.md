# Building and testing Helios

Run all commands from the project root.

## Build the full Windows release

Run `python tools/build.py --desktop` to build the Windows x64 app and web packages. You need Python 3.11+, PowerShell 7.4+, and two NuGet packages. On the first run, the build downloads the packages and checks their SHA-256 digests. See [dependency versions, caching, and offline builds](../native/build/README.md).

In addition to the Lively packages, this produces `Helios-Setup.exe`, `Helios-Install.zip`, `Helios-Portable-x64.zip`, and `Helios-Windows.zip`, the complete distribution including source code. The project’s executables are unsigned.

## Build the web version

The web build uses only the Python 3.11 or later standard library. The repository includes the images and astronomy library, so this step works offline.

```powershell
py -3.12 tools/build.py
```

On Linux, use `python3` in place of `py -3.12`. The build generates `app/resources.js` with the original images encoded as data URIs and `app/settings.js` with the Lively settings. It then writes the ready-to-import Lively packages, standalone HTML preview, static Windows theme, source archive, and portable distribution to `dist`. Run `python tools/build.py --player-only` to skip the outer archives. Each build replaces existing files with the same names.

During development, run `python tools/pack_resources.py` and open `app/index.html?preview` through a local test server. You can also double-click the built HTML file. Run the resource command again after changing images or `LivelyProperties.json`. Rebuild the ZIP before importing the updated wallpaper into Lively. The source archive omits the generated copy of `resources.js` to avoid duplicating the images.

## Tests

**Player and settings panel.** Run `python tools/desktop.py dist/SolarSystem-Lively.zip view-test --site-only` to create the player’s local pages. With Playwright and Chromium installed, run `python tests/native_bridge.py view-test/site --report docs/native-checks.json` to test messaging between them. Run `pwsh -NoProfile -File native/tests/Layer.Tests.ps1` to check desktop window selection and pause logic. These tests simulate system services. Verify actual Explorer integration separately on Windows 11.

**Astronomical accuracy.** Open `dist/Helios-Report.en.html` for English or `dist/Helios-Report.html` for Russian. The original 1.2.0 download includes the Russian report only. The report uses the same computation module as the wallpaper. Select any of 18 reference times to view the positions of all eight planets and compare their original coordinates with NASA/JPL Horizons. Selecting a planet in the table highlights its orbit.

**Distribution.** After building, run `python tests/release_check.py dist` to verify checksums, nested archive contents, paths, links, and byte-for-byte matches between embedded assets and their originals. The check uses only the Python standard library.

**Node.js and Windows helpers.** Node.js 20 or later runs the tests without third-party packages. In Windows PowerShell, specify the full filenames.

```powershell
node --test tests/astro.test.cjs tests/geometry-qa.test.cjs tests/maps.test.cjs tests/calendar.test.cjs
powershell.exe -NoProfile -File tests/windows.ps1
```

The second command uses test data. It neither installs a wallpaper nor takes a screenshot. If your local execution policy blocks scripts, leave the policy in place. On Linux, run this test with `pwsh`.

**Browser, textures, and performance.** The additional browser tests require Playwright and Chromium. Pixel comparisons of the texture maps use Pillow. Profiling on Linux uses psutil. Installing these developer tools for the first time requires internet access. Tests inject timestamps inside the page and leave the operating system clock and time zone unchanged.

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/browser_check.py --package dist/SolarSystem-Lively.zip --preview dist/Helios-Preview.html
python tests/guide_check.py dist
python tools/maps_verify.py --pixels
```

To use an installed copy of Chromium, set the `CHROMIUM` environment variable to its executable path. Playwright serves local files at a test URL and blocks external requests, so you can run the tests without a separate server.

- On Linux, run `python tests/profile.py --package dist/SolarSystem-Lively.zip` to profile the player.
- The command `python tests/cab_check.py dist/Helios.deskthemepack dist/fallback.jpg` requires the system libarchive library.
- On Windows, use the tools in the `windows` folder.

## Screenshots and demonstrations

- `python tools/capture.py --out samples` captures frames and updates `still/fallback.jpg` and the thumbnail using the current UTC time.
- Run `python tools/gear_demo.py dist shots` to record the settings panel.
- Run `python tools/showcase.py --frames shots --target demo.mp4 --width 1920` to record the scene at test dates. You need FFmpeg with libx264 and about 1 GB of free space for frames.

These scripts are development tools and are omitted from the player.

## GitHub Actions

The [CI template](ci.yml) contains the commands for Ubuntu 24.04. To run the checks automatically, enable GitHub Actions in your repository and copy the file to `.github/workflows/ci.yml`. The job runs on pushes to `main` and on pull requests. It has read-only access to the source, builds the web version, and runs the archive, Node.js, and PowerShell tests. Testing on Ubuntu leaves Windows Explorer behavior unverified.
