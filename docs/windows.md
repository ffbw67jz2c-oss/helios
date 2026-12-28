# Helios with Lively Wallpaper on Windows 11

If you downloaded the standalone installer, follow the [Helios app guide](desktop.md). The steps below apply to Lively Wallpaper, a free app by rocksdanister. The wallpaper works offline. Installing Lively and synchronizing the clock for the first time may require internet access. You can complete all steps manually without running scripts.

**Choose a library language before importing.** Use `SolarSystem-Lively-EN.zip` for an English library card or `SolarSystem-Lively.zip` for a Russian card. Both packages let you switch the wallpaper interface between **RU** and **EN** at the top of the settings panel.

## 1. Save your current settings

1. Before installing or changing settings, press **Win+I** and go to **Personalization → Themes**. If available, use **Save** to save the current theme under a new name. Note the theme name and record the mode and accent color under **Colors**. Keep your original picture or slideshow folder on disk. For Windows Spotlight, simply note that mode.
2. If you already use Lively, record the wallpaper on each monitor, the display arrangement, and your pause and startup settings. Also check **Windows Settings → Apps → Startup**. Taking a picture of these screens can help.
3. If you downloaded the full bundle, extract the outer archive and leave the inner wallpaper ZIP intact. Optionally run `windows\01-Start.cmd`. Before opening Lively, this helper writes selected settings to a new text file in `%LOCALAPPDATA%\HeliosWallpaper\Backups`. It selects `SolarSystem-Lively.zip` in File Explorer and tries to open the installed Microsoft Store version of Lively. If you want the English card, select `SolarSystem-Lively-EN.zip` yourself.

The record includes settings and paths from the standard Lively folders and the current Windows profile. The estimated Desktop Window Manager (DWM) color may differ from the color shown in Settings. If Lively was running, it may not have saved your latest changes to disk yet. Keep the saved theme and your notes separately. Each run creates a fresh record. The helper does not copy photos, the wallpaper library, or individual wallpaper profiles.

## 2. Install and launch

1. Open Lively from Start or its system tray icon. If needed, install [Lively Wallpaper from the Microsoft Store](https://apps.microsoft.com/detail/9ntm2qc6qws7) or use the [official installer on GitHub](https://github.com/rocksdanister/lively/releases). You need only one version. The helper downloads and installs nothing.
2. In Lively settings, keep **WebView2 / Edge** as the web wallpaper player. If enabled, temporarily turn off the desktop picture and lock screen picture options. This prevents Lively from replacing the Windows background with a snapshot of the wallpaper.
3. Select the target monitor in the displays panel. For a single display, choose **Screen**. Drag the selected wallpaper ZIP from File Explorer into Lively, or use **Add Wallpaper → Browse**. Wait for the Helios card to appear in **Library**, then click it. Use the existing card on subsequent launches.
4. Press **Win+D**. The scene should appear behind the desktop icons. To change its settings, right-click the card in Lively and select **Customize Wallpaper**. On a 27-inch QHD monitor, keep the native **2560 × 1440** resolution and choose a comfortable Windows display scale. Helios defaults to high quality and a 30 fps cap. Try 60 fps if your hardware has enough headroom.

**Gear and saved preferences.** In Lively, choose **Input device → Mouse** to activate the gear in the upper-right corner. Enable **Disk cache** in the web player settings to save changes made through the gear. With caching disabled, these changes may reset when the wallpaper restarts. Lively stores the card settings separately and sends any values you change there to the scene.

**Automatic startup.** Enable **Lively Settings → General → Start with Windows**. Check the Lively toggle in **Windows Settings → Apps → Startup**. The wallpaper should appear automatically the next time you sign in. Closing the Lively window normally leaves the app running in the system tray. **Exit** closes it completely.

## 3. Check the clock and automatic pause

**Time.** Press **Win+I** and open **Time & language → Date & time**. Check the date, time, and time zone. If the clock is wrong, enable **Set time automatically** and click **Sync now** while connected to the internet. You can choose your time zone manually. Planet positions follow the current UTC instant. Changing only the time zone while UTC remains correct should leave the planets in place. After a manual correction, verify the time on the wallpaper. On a managed PC, leave organizational settings unchanged.

**Pause.** In **Lively Settings → Performance → Wallpaper playback**, select the pause icon **Ⅱ** for **Applications fullscreen**. Leave **Pause algorithm** set to **Grid**. For multiple monitors, use **Pause rule** to choose whether to pause per display or across all displays. You can also pause the wallpaper on battery power and in battery saver mode.

**Test.** Press **F11** to put a browser into full-screen mode. Wait 15 seconds, return to the desktop, and check that the scene resumes at the current time. A game’s GPU usage alone cannot tell you whether the wallpaper is still rendering. Compare the two measurements in section 5. Grid can also trigger when windows cover nearly the entire screen.

## 4. Optional Windows appearance

Once you have saved your existing theme, you can open **Helios.deskthemepack**. The easiest time to apply it is before starting the live wallpaper. The package contains a standard [Windows theme](https://learn.microsoft.com/en-us/windows/win32/controls/themesfileformat-overview) and an embedded copy of the static background. It requests dark mode for Windows and apps, an amber **#D8953D** accent, and the **Fit** picture setting to preserve proportions. Install the Lively package as described in section 2 for animation and calendar synchronization. If Windows applies only some theme settings, set the rest manually.

Press **Win+I** and open **Personalization → Colors**. Select **Dark** mode. Set the accent color to **Manual**, then select **View colors → More**. Try amber **#D8953D** (RGB 216, 149, 61). If Windows restricts this shade for contrast, choose a similar built-in color. Showing the accent color on the taskbar is optional.

For a still wallpaper, close the Lively wallpaper on this display and choose **Personalization → Background → Picture → Browse photos → fallback.jpg**. This changes the Windows background. The still image remains fixed as time passes.

## 5. Measure resource usage on your PC

Results depend on the driver, resolution, frame rate, and number of monitors. If Windows reports the display resolution, refresh rate, and driver version for the adapter, the helper shows those details only in the measurement window. With multiple displays, verify the target display mode in **Settings → System → Display → Advanced display**.

| Test | Procedure |
|---|---|
| Desktop visible | Wait one minute after startup. Minimize the library to the system tray. Run `windows\03-Measure.cmd`, press **Win+D** within 8 seconds, and leave the scene visible for 40 seconds. |
| Full screen | Run the command again. Within 8 seconds, switch to a blank browser tab and press **F11**. After 40 seconds, leave full-screen mode and return to the measurement window. |
| Results | Compare the averages and peaks in the two windows. Each run writes a timestamped CSV to `%LOCALAPPDATA%\HeliosWallpaper\Measurements`. Use the timestamps to identify the runs. |

Each run samples about every two seconds for roughly 30 seconds. It includes Helios, Lively, and their child processes, including WebView2, in the current session. The `Players` column lists the detected players. If both are running, the helper combines their measurements. Run one player at a time to measure it individually. Pausing should reduce computation and rendering load. Memory may remain allocated.

- **CPU** measures the increase in processor time relative to elapsed time and the number of logical processors. It counts processes present at both ends of each interval.
- **GPU** estimates utilization of the busiest engine using available Windows counters. For each engine on a given adapter, the helper sums the contributions of the selected processes. The field stays blank if no reading is available.
- **RAM** sums process working sets in MiB. Shared pages can be counted more than once.
- **Dedicated GPU memory by process** sums the available WDDM `DedicatedUsage` counters for the players and their child processes across all adapters. The CSV column `GpuDedicatedProcessSumBytes` reports bytes. The measurement window displays MiB. A blank field means no readings were available. A measured zero appears as zero.

Shared graphics resources [can be counted more than once](https://devblogs.microsoft.com/directx/gpus-in-the-task-manager/). Microsoft also [documents a problem with per-process counters on Windows 10](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/gpu-process-memory-counters-report-wrong-value). An increasing total alone does not establish a memory leak. To check dedicated memory use across the whole adapter, open **Task Manager → Performance → GPU → Dedicated GPU memory**.

To measure manually, press **Ctrl+Shift+Esc** and open **Details**. Use **Select columns** to enable **CPU**, **Memory (working set)**, **GPU**, and **GPU engine** where available. Check Lively, Lively.Player.WebView2, and their associated msedgewebview2 processes. Other apps also use msedgewebview2. If usage is high, lower the frame rate cap or quality in the wallpaper settings and repeat the test.

## 6. Capture the desktop

Hide personal files and notifications. Run `windows\04-Screenshot.cmd`. To confirm, type **1**, press **Enter**, then immediately press **Win+D**. After 8 seconds, the helper saves one PNG of the primary display to `%LOCALAPPDATA%\HeliosWallpaper\Screenshots` and selects it in File Explorer. The image includes everything visible on that screen, including the taskbar. The script leaves the clipboard untouched and sends nothing. Any other response cancels the capture.

For a manual capture, use Windows Snipping Tool with a delay and choose the desired area. For a private screenshot, check automatic saving and clipboard synchronization first. Choose a local folder outside cloud sync.

## 7. Restore your previous desktop

1. Open Lively from the system tray. On the target display, select the previous card or choose **Close Wallpaper**. In **Span** or **Duplicate** mode this can affect all displays. Restore the previous display arrangement first if necessary.
2. Run `windows\02-Rollback.cmd` to open the backup folder, if records exist, and the Windows **Themes** page. Choose the record from before your first change. Manually restore only the pause, startup, browser, and picture replacement options you changed. The helper leaves current settings intact.
3. If you changed the Windows appearance, select your saved theme and check **Background** and **Colors**. Restore the original background mode or choose the original picture. If desired, remove just the Helios card from the library.
4. If you installed Lively specifically for Helios and no longer need it, export any wallpapers you want to keep first. Uninstalling the Store version may delete its local library. Remove the app through **Settings → Apps → Installed apps**. Once you have checked the restored desktop, you can delete the helpers’ records separately.

## Troubleshooting

- **PowerShell scripts are blocked.** Use the manual steps above. Leave the execution policy and file protections in place. The helpers require no administrator privileges.
- **Lively rejects the file.** Select the inner ZIP and check that its root contains `LivelyInfo.json` and `index.html`. Run Lively and File Explorer with the same standard user privileges.
- **The screen is blank.** Turn off manual pause, press **Win+D**, and check the selected monitor. Check WebView2 and Windows updates. If the runtime is missing, use the [official Microsoft WebView2 Runtime page](https://developer.microsoft.com/microsoft-edge/webview2/). You can use `fallback.jpg` while troubleshooting.
- **Finding saved files.** Paste a path such as `%LOCALAPPDATA%\HeliosWallpaper` directly into the File Explorer address bar. Records can contain local paths, and screenshots can show private information. Review them before sharing.

These instructions were checked against [Lively 2.2.1.0](https://github.com/rocksdanister/lively/releases/tag/v2.2.1.0), its [installation guide](https://github.com/rocksdanister/lively/wiki/Getting-Started), [ZIP format](https://github.com/rocksdanister/lively/wiki/Lively-Wallpaper-File), [web player](https://github.com/rocksdanister/lively/wiki/Web-Player), and [pause rules](https://github.com/rocksdanister/lively/wiki/Performance). Labels may vary across versions. Script syntax and calculations were tested in PowerShell 7 on Linux with simulated data. Launching the app on Windows, capturing the desktop, and measuring performance on a target PC remain unverified.
