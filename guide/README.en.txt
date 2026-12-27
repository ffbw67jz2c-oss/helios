HELIOS 1.2   /   The Solar System in real time
Windows 11 x64   ·   English quick start

PREVIEW WITHOUT INSTALLING

Open Helios-Preview.html in Edge or Chrome with WebGL 2 enabled. Press S
or click the gear at the top right. Save frame exports a PNG without the
labels. The preview, Windows app and Lively each store their own settings.

LANGUAGE

Click EN for English or RU for Russian at the top of the settings panel.
The interface, planet labels and date display change immediately. Your
choice is saved when local storage is available. Helios defaults to
Russian on systems with a Russian interface and English elsewhere.
Changing languages leaves the clock, time zone and planet positions alone.

INSTALL ON WINDOWS 11 x64

1. Extract Helios-Windows.zip. Stop any other live wallpaper on your
   primary display. If you are upgrading, exit the previous version first.
2. Open Helios-Setup.exe, choose EN and click Install and launch. Leave
   startup enabled to launch Helios whenever you sign in. Helios installs
   for the current user and preserves your Windows background and colors.
3. Press Win+D and click the small gear at the top right. If the gear is
   hidden, click a blank spot on the desktop or click the Helios icon next
   to the clock. You may need to expand the hidden icons first.

Helios requires WebGL 2, .NET Framework 4.8 and Microsoft Edge WebView2.
Windows 11 usually includes these components. You can get WebView2 from
https://developer.microsoft.com/microsoft-edge/webview2/

The installer and app are unsigned. If Windows blocks them or your package
omits the EXE, keep security protections enabled and try Lively below.
Desktop integration was tested using simulated Windows services. Operation
on a real Windows 11 desktop remains unverified.

If you downloaded Helios-Portable-x64.zip separately, extract everything
to a folder you intend to keep and open Helios.exe. Turn off Start with
Windows before moving that folder.

USE LIVELY WALLPAPER INSTEAD

1. Note your current wallpaper and startup settings. Before applying any
   Windows theme, save your existing one under Settings → Personalization
   → Themes. Keep the original background picture in a safe place.
2. Install the free Lively Wallpaper app by rocksdanister if needed.
   https://apps.microsoft.com/detail/9ntm2qc6qws7
3. Select a display in Lively. Drag SolarSystem-Lively-EN.zip into Lively
   without extracting that ZIP. Click the new Helios card in the library.
   Keep WebView2 as the web player. The English ZIP gives you an English
   settings card. For a Russian card, import SolarSystem-Lively.zip.
4. Enable mouse input to use the gear and disk caching to retain changes
   between launches. You can also right-click the card in Lively to
   customize the wallpaper. The card uses its own saved values.
5. To start at sign-in, turn on Start with Windows in Lively. Under
   Performance, set full-screen apps to pause the wallpaper.

OPTIONAL WINDOWS THEME

Helios.deskthemepack applies a dark theme, an amber accent and a static
background. It changes Windows personalization settings. Start Helios or
Lively for animation. For a still image alone, select fallback.jpg under
Settings → Personalization → Background.

CUSTOMIZE THE WALLPAPER

View       Adjust the camera, zoom, orbit lines and planet labels.
Time       Show local time and date or speed up the simulation. Select Now
           to return to the actual date and time.
Graphics   Adjust the Sun, dust, quality, frame rate and frame counter.

Changes take effect immediately. Use the arrow to move the panel. Select
Done or press Esc to close it. Reset all restores defaults. High quality
and 30 fps are the initial settings. Try 60 fps if your GPU has headroom.
Every launch starts in real time.

STOP OR REMOVE THE WALLPAPER

Windows app or portable version
Right-click the Helios icon next to the clock. You can pause, change
Start with Windows or select Exit to return to the previous background.
To remove the app, choose Stop and remove shortcuts… and confirm. Once
Helios closes, delete the version folder it opened. To erase the settings
shared by all versions, close every copy of Helios and delete only the
WebView2 folder and language.txt from %LOCALAPPDATA%\HeliosWallpaper.

Lively
Switch back to your previous wallpaper or close the wallpaper on the
selected screen. Restore any startup options you changed and remove
the Helios card from the library if you no longer need it.

If you applied the optional Windows theme, select your saved theme under
Settings → Personalization → Themes and restore any color changes.

TIME AND ACCURACY

In Now mode, Helios uses the computer's clock and calculates all eight
planet positions locally for the same UTC instant. The time zone affects
the local clock. If the displayed time looks wrong, check Windows clock
synchronization. The supported years are 1900 through 2100 inclusive.

Helios preserves the direction from the Sun to each planet. It shortens
distances and enlarges the bodies for visibility. Textures, clouds, plasma,
dust and asteroids are artistic effects. Helios-Report.html compares the
model with NASA/JPL Horizons at 18 test dates.

OPTIONAL TOOLS AND FILES

The PowerShell helpers, technical documentation and numerical report
are in Russian. You can install and use Helios without running any helper.

  windows\01-Start.cmd       Records selected Windows and Lively settings
                             and helps locate the original Lively ZIP.
  windows\02-Rollback.cmd    Opens saved records and theme settings for
                             manual restoration.
  windows\03-Measure.cmd     Measures Helios and Lively processes. Press
                             Win+D within eight seconds. Repeat with a
                             full-screen window to compare the results.
  windows\04-Screenshot.cmd  Captures the primary display after confirmation
                             and an eight-second delay. Hide personal files
                             and notifications first.

Reports and screenshots stay in %LOCALAPPDATA%\HeliosWallpaper.
If PowerShell is restricted, leave the policy in place and skip the helpers.

Helios-Source.zip contains the source and tests. See docs\verification.md
for test conditions and limitations, and app\assets\maps\CREDITS.md for
map sources, authors and licenses.
