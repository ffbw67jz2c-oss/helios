# Helios · The Solar System in real time

**English** · [Русский](README.md)

Helios is a live wallpaper for **Windows 11 x64**. It keeps the Sun at the center of your desktop and calculates the positions of all eight planets from your computer’s clock. The scene runs offline, without audio or location access.

[Download for Windows](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Install.zip) · [Watch the settings demo](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Gear.mp4) · [All release files](https://github.com/ffbw67jz2c-oss/helios/releases/tag/v1.2.0) · [Build from source](#build-from-source)

![The Sun, all eight planets and a golden asteroid belt against a dark star field](still/fallback.jpg)

*WebGL frame at 2560 × 1440. [Map credits and usage terms](app/assets/maps/CREDITS.md).*

## Choose your language

Select **EN** or **RU** at the top of the settings panel. The controls, planet labels and date display switch immediately. The camera stays in place and the simulation keeps running.

On first use, Helios starts in Russian if Windows or the browser uses Russian, and in English otherwise. You can also select a language in the installer. Your choice persists when local storage is available. The standalone app, browser preview and Lively keep separate settings.

<details>
<summary>See the settings panel in English</summary>

![Helios settings showing camera controls and planet labels in English](still/settings-en.png)

*The arrow moves the panel to the opposite corner. [Map credits](app/assets/maps/CREDITS.md).*
</details>

## Get started

| Version | How to run it |
|---|---|
| **[Windows x64 installer](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Install.zip)** | Extract the ZIP, open `Helios-Setup.exe` and click **Install and launch**. Leave startup enabled to launch Helios when you sign in. |
| [Portable app](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Portable-x64.zip) | Extract everything into one folder and run `Helios.exe`. |
| [Lively Wallpaper](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/SolarSystem-Lively-EN.zip) | Drag the ZIP into [Lively](https://apps.microsoft.com/detail/9ntm2qc6qws7) without extracting it. Enable mouse input and disk caching. |
| [Browser preview](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Preview.html) | Download the HTML file and open it in Edge or Chrome with WebGL 2. Click the gear or press **S**. Select **Save frame** to export a PNG. |

The Lively package above gives you an English settings card in the Lively library. For a Russian card, use [SolarSystem-Lively.zip](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/SolarSystem-Lively.zip). Both packages let you switch the wallpaper interface between English and Russian.

> [!IMPORTANT]
> The standalone app uses the primary display and requires .NET Framework 4.8, WebGL 2 and the [WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The installer and app are unsigned. If Windows blocks them, keep your security protections enabled and use the Lively package. Desktop integration has been tested with simulated Windows services. A live Windows 11 desktop test is still pending.

Before starting Helios, stop any other live wallpaper on the same display. If you are upgrading, exit the previous version first. Press **Win+D** and click the gear at the top right. If the gear is hidden, click an empty spot on the desktop or click the Helios icon next to the clock.

## Explore the scene

- **View** changes the camera angle, zoom, orbit lines and planet labels. Look for the shadow of Saturn’s rings or Earth’s night lights beneath the clouds.
- **Time** shows the local clock and lets you watch a day or a week pass in one second. Select **Now** to return to real time. Each launch starts in **Now** mode.
- **Graphics** adjusts the Sun’s brightness, dust and asteroid density. Choose one of three quality levels and a 30 or 60 fps limit.

Changes take effect immediately. Click **Done** or press **Esc** to close the panel. **Reset all** restores the defaults.

**To stop the Windows app**, right-click its icon next to the clock and choose **Exit**. To uninstall, choose **Stop and remove shortcuts…** and confirm. After Helios exits, delete the version folder it opened. Helios leaves the original Windows background in place. If you use Lively, switch back to your previous wallpaper in its library. [Full setup and removal instructions](guide/README.en.txt)

## Time and accuracy

In **Now** mode, one minute on the desktop equals one minute in the model. After sleep or months offline, Helios calculates the current positions directly. Two users viewing the same UTC instant with the same camera settings see the same planetary configuration, even in different time zones.

[Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy/tree/v2.1.19) calculates heliocentric positions, velocities and orientations for the same moment. Helios preserves the direction from the Sun to each planet while compressing distances and enlarging the bodies for visibility. The cloud layers, plasma, dust and asteroids are artistic effects.

The supported range is **1900–2100**. Across 144 planetary positions on 18 test dates, the largest angular difference from NASA/JPL Horizons was **0.00598°**. The error may be larger between those dates.

[Calculation details](docs/astronomy.md) · [Rendering and scale](docs/scene.md) · [Test results](docs/verification.md) · [Interactive report](https://github.com/ffbw67jz2c-oss/helios/releases/download/v1.2.0/Helios-Report.html)

## Build from source

The web version needs Python 3.11 or later. Run these commands from the project root.

```sh
python tools/build.py --out dist
python tests/release_check.py dist
```

Open `dist/Helios-Preview.html`. To build the Windows app and installer, install PowerShell 7.4 or later and run `python tools/build.py --desktop`. On the first run, the build downloads two NuGet dependencies and checks their SHA-256 hashes.

| Directory | Contents |
|---|---|
| [app](app/) | Astronomy, camera, clock, WebGL 2 renderer, GLSL shaders, settings and textures |
| [native](native/) | Windows host, C# installer, WinForms, WebView2 and desktop integration |
| [windows](windows/) | Optional PowerShell tools for recording settings, measuring resource use and capturing the desktop |
| [tools](tools/) | Build scripts, procedural textures, reference data and demo capture |
| [tests](tests/) | Astronomy, calendar, geometry, interface and packaging tests |

The optional PowerShell utilities, detailed technical documentation and interactive report are in Russian.

[Build and test notes](docs/build.md) · [Windows build details](native/build/README.md) · [Changelog](CHANGELOG.md) · [Report a bug](https://github.com/ffbw67jz2c-oss/helios/issues/new)

## Credits and terms

The [project terms](LICENSE.md) and [image credits](app/assets/maps/CREDITS.md) also apply to frames captured from the scene. Astronomy Engine uses the MIT license. The Jupiter and Saturn maps use [CC BY 3.0](app/assets/maps/CC-BY-3.0.txt). Other materials remain subject to their respective rights holders’ terms.
