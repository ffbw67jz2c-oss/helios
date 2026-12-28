# Helios 1.2 for Windows 11 x64

## Choose a language

Select **RU** or **EN** in the installer or at the top of the settings panel. The standalone app saves your choice in `%LOCALAPPDATA%\HeliosWallpaper\language.txt`. Until you choose a language, Helios uses Russian if your Windows display language is Russian and English otherwise. The web version uses your browser language and saves your preference in local storage. Existing shortcuts keep their names for compatibility with earlier versions. **Reset all** restores the default view and time mode while keeping your language preference.

## Install the wallpaper

1. Extract the ZIP if you downloaded an archive. If Lively or another app is already showing a live wallpaper on your primary display, note its name and stop it on that display. If you are upgrading, exit the previous version of Helios from the icon next to the clock. Open `Helios-Setup.exe` to install Helios for your Windows account.
2. Leave **Start Helios when I sign in to Windows** selected and click **Install and launch**. Setup extracts the app to `%LOCALAPPDATA%\HeliosWallpaper\Desktop\<version>`. Once Helios renders its first frame, it creates a **Helios — Solar System** shortcut in the Start menu. With automatic startup enabled, it also adds a shortcut to your Startup folder.
3. Press **Win+D** and click the gear in the upper-right corner. The gear appears when the desktop is active and brightens when you hover over it. If you cannot see it, click a blank area of the desktop. You can also left-click the Helios icon next to the clock. You may need to expand the hidden icons with **∧**.
4. Adjust the view. The arrow at the top temporarily moves the panel to the opposite side. Changes take effect immediately. Click **Done** or press **Esc** to close the panel. Select **Reset view** to restore the original camera angle or **Reset all** to restore all defaults except language. Every restart returns the clock to real time (1:1).

Helios requires WebGL 2, .NET Framework 4.8 or 4.8.1, and the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). These are usually available on Windows 11. The app runs locally on your primary display without administrator privileges, a separate server, or Lively. Both the installer and player are unsigned. If Windows blocks them, keep your security settings in place and use [Lively Wallpaper from the Microsoft Store](windows.md).

## Run the portable version

Extract `Helios-Portable-x64.zip` to a folder you plan to keep and run `Helios.exe`. No installation is required. To launch automatically at sign-in, right-click the icon next to the clock and select **Start with Windows**. The portable version also stores settings in your Windows profile. Turn off automatic startup before moving the folder.

## Manage, troubleshoot, and remove Helios

- **Playback.** Right-click the icon next to the clock to pause or restart the wallpaper or change startup settings. Helios pauses rendering when you lock Windows, when your PC sleeps, or when it detects a full-screen app on your primary display. When playback resumes in **Now** mode, it uses the current system time.
- **Exit.** Select **Exit** to stop the wallpaper until the next launch. Helios leaves your Windows theme, colors, and static wallpaper unchanged. If you previously stopped another live wallpaper, re-enable it in its own app.
- **Uninstall.** Select **Stop and remove shortcuts…** and confirm. After Helios exits, delete the version folder that opens in File Explorer. You can delete earlier version folders individually. All versions share WebView2 data and wallpaper settings in `%LOCALAPPDATA%\HeliosWallpaper\WebView2`. Delete this folder only if you want to clear that data and all instances of Helios are closed. The separate `language.txt` file stores your language choice. Other folders alongside it may contain measurements, backup records, and screenshots.
- **Explorer restart.** Allow time for Helios to reconnect after Windows Explorer restarts. Select **Restart wallpaper** if necessary. Placing the wallpaper behind icons depends on Explorer internals that Microsoft may change in an update. If the wallpaper still does not appear, exit Helios and try installing through Lively.
- **Desktop checks.** Enable **Graphics → Show frame rate and resolution**. Close the panel and check that desktop icons, the context menu, **Win+D**, and the taskbar all work. Exit the app and verify that your previous wallpaper is intact. To check automatic startup, sign in as usual the next time you start Windows.

## How it works

The player loads local pages in WebView2. A window behind the desktop icons renders the 3D scene. The small gear in the corner accepts clicks and opens a separate settings window. That window sends changes to the running scene, so the panel needs no second 3D rendering context. Helios uses no global input hooks. Inside the app, `https://helios.invalid/` maps to the local `site` directory containing the scripts, textures, and licenses.

[Tests and limitations](verification.md) · [Install through Lively](windows.md)
