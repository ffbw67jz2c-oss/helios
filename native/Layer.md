# Windows desktop layer

`DesktopLayer.cs` targets Windows 11 x64, .NET Framework 4.8, and C# 7.3. Build for x64 with a PerMonitorV2 manifest and run as a standard user. Use a borderless wallpaper window with no taskbar button. Disable automatic form scaling and show the window without taking focus. It covers the entire primary display, including the area behind the taskbar.

## Calls on the UI thread

1. Wait for `IsExplorerReady()` to return true. Get the hidden form’s window handle and call `Attach(hwnd, out error)`. If attachment fails, close the form to leave the existing wallpaper visible.
2. Show the form with `ShowWithoutActivation`. Call `IsAttached(hwnd)` immediately after showing it and periodically thereafter. Keep the message loop independent of the form’s lifetime. If Explorer’s window disappears, the display geometry changes, or the attachment breaks, close the old form and wait for the shell to be ready before creating a replacement. Avoid reading a destroyed form’s `Handle` property to check its state. WinForms may recreate the window.
3. `DesktopActive()` checks the foreground window to determine whether the desktop is active. The module does not intercept keyboard or mouse input. Use a separate window for interactive controls.
4. `FullscreenApp()` checks whether another foreground window’s client area covers the entire primary display. This is a heuristic. A maximized borderless app can also satisfy it when the taskbar is hidden.

## Compatibility

Microsoft provides no public API contract for placing live wallpapers under desktop icons. The `0x052C` message and Explorer’s window hierarchy may change between Windows versions. We used [Lively’s source code](https://github.com/rocksdanister/lively/blob/bbffe033a85e5b4b6f65e127bd01efef72ffa703/src/Lively/Lively/Core/WinDesktopCore.cs) to study window ordering. The Helios implementation was written for this project.

In the classic layout, Helios uses the `WorkerW` layer behind the window containing the icons. On newer builds, including 24H2, if `Progman` has the `WS_EX_NOREDIRECTIONBITMAP` style, Helios places its own window inside `Progman` between `SHELLDLL_DefView` and `WorkerW`. The check immediately after showing the window can restore its position in the Z order. Helios leaves the styles and order of system windows unchanged. The module returns an error if it cannot identify the layout.

Calling [SetParent](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-setparent) across processes with different DPI awareness modes can change scaling behavior. [MapWindowPoints](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-mapwindowpoints) accounts for the parent’s coordinate system and mirrored layouts. After attachment, the module checks the window bounds in screen coordinates.

Test on the target Windows system with its installed Explorer and driver versions. Compiling on Linux cannot verify placement under desktop icons. First stop any other animated wallpaper running on that display. Check **Win+D**, opening desktop icons and menus, the settings gear, a full-screen window, wake from sleep, and stopping the wallpaper.

From the source root, run `pwsh -NoProfile -File native/tests/Layer.Tests.ps1`. The test compiles only the managed logic and replaces all OS calls with a simulated window hierarchy. It runs 32 checks across both window layouts without accessing the desktop. The script was tested with PowerShell 7.4.
