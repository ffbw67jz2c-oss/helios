#requires -Version 5.1
# Unit tests for DesktopLayer. No native entry points, Shell or user system calls.
# Run in a fresh PowerShell process from the source root:
# pwsh -NoProfile -File native/tests/Layer.Tests.ps1
$ErrorActionPreference = 'Stop'
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'DesktopLayer.cs'
$cs = [IO.File]::ReadAllText($source)
$marker = 'private const string U = "user32.dll";'
$cut = $cs.IndexOf($marker, [StringComparison]::Ordinal)
if ($cut -lt 0 -or $cut -ne $cs.LastIndexOf($marker, [StringComparison]::Ordinal)) {
    throw 'Native API boundary changed. Review the test harness.'
}
# Compile only the managed logic. All OS services below are simulated.
$head = $cs.Substring(0, $cut)
$stubs = @'
private static bool modern, order, missing;
private static readonly IntPtr mgr = (IntPtr)11, shell = (IntPtr)12, view = (IntPtr)13;
private static readonly IntPtr background = (IntPtr)14, wall = (IntPtr)15;
private static IntPtr fg = shell, parent = Nil;
private static IntPtr GetShellWindow() { return mgr; }
private static IntPtr GetForegroundWindow() { return fg; }
private static IntPtr GetParent(IntPtr h)
{
    if (h == wall) return parent;
    if (h == view) return modern ? mgr : shell;
    return h == background && modern ? mgr : Nil;
}

private static IntPtr SetParent(IntPtr h, IntPtr p)
{
    if (h != wall) throw new Exception("Modified external window parent");
    parent = p;
    return Nil;
}

private static IntPtr GetWindow(IntPtr h, uint command)
{
    if (command != 3) throw new Exception("Unknown sibling query");
    if (h == background) return order ? wall : view;
    if (h == wall) return order ? view : Nil;
    if (h == view) return order ? Nil : wall;
    return Nil;
}

private static int width = 2560, height = 1440, dx = 0, frameHeight = 1440;
private static Rect frame;
private static uint GetCurrentProcessId() { return 20; }
private static uint GetWindowThreadProcessId(IntPtr h, out uint id)
{
    bool explorer = h == mgr || h == shell || h == view || h == background;
    id = h == wall ? 20u : explorer ? 2u : 9u;
    return 1;
}

private static uint GetDpiForWindow(IntPtr h) { return 120; }
private static bool IsIconic(IntPtr h) { return false; }
private static bool IsWindowVisible(IntPtr h) { return true; }
private static bool IsHungAppWindow(IntPtr h) { return false; }
private static int MapWindowPoints(IntPtr from, IntPtr to, ref Rect area, uint count)
{
    // The wallpaper container spans another screen to the left of primary.
    int d = to == Nil ? dx : 1280;
    area.Left += d;
    area.Right += d;
    return d;
}

private static bool GetWindowRect(IntPtr h, out Rect r)
{
    r = h == wall ? frame : new Rect { Left = -1280, Right = 2560, Bottom = 1440 };
    return true;
}
private static bool GetClientRect(IntPtr h, out Rect r)
{
    r = new Rect { Right = 2560, Bottom = frameHeight };
    return true;
}
private static IntPtr MonitorFromPoint(Point p, uint m) { return (IntPtr)1; }
private static bool GetMonitorInfoW(IntPtr h, ref Monitor info)
{
    info.Bounds = new Rect { Right = width, Bottom = height };
    return true;
}

private static IntPtr style = Nil, exstyle = Nil;
private static IntPtr GetWindowLongPtrW(IntPtr h, int k)
{
    if (h == wall) return k == Style ? style : exstyle;
    if (modern && h == mgr && k == ExStyle) return (IntPtr)NoRedirection;
    return Nil;
}
private static IntPtr SetWindowLongPtrW(IntPtr h, int k, IntPtr v)
{
    if (h != wall) throw new Exception("Modified external window style");
    if (k == Style) style = v;
    else exstyle = v;
    return Nil;
}
private static IntPtr SendMessageTimeoutW(IntPtr h, uint msg, UIntPtr w, IntPtr l,
                                          uint flags, uint us, out UIntPtr result)
{
    if (h != mgr || msg != 0x052c || us > 1000)
        throw new Exception("Unexpected message to Explorer");
    result = UIntPtr.Zero;
    return (IntPtr)1;
}

private static bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int height, uint flags)
{
    if (h != wall) throw new Exception("Modified external window placement");
    if ((flags & NoActivation) == 0) throw new Exception("Unexpected focus change");
    order = modern && a == view;
    if ((flags & NoMove) == 0)
        frame = new Rect { Left = x - 1280, Right = x - 1280 + w, Top = y, Bottom = y + height };
    return true;
}
private static bool SetLayeredWindowAttributes(IntPtr h, uint color, byte alpha, uint flags)
{
    return h == wall && alpha == 255;
}

private static IntPtr FindWindowW(string name, string title) { return mgr; }
private static IntPtr FindWindowExW(IntPtr p, IntPtr after, string c, string title)
{
    if (c == "SHELLDLL_DefView") return p == (modern ? mgr : shell) ? view : Nil;
    if (c == "WorkerW")
    {
        if (missing) return Nil;
        if (modern && p == mgr && after == view) return background;
        if (!modern && p == Nil)
        {
            if (after == Nil) return shell;
            if (after == shell) return background;
        }
    }
    return Nil;
}
private static int GetClassNameW(IntPtr h, StringBuilder s, int count)
{
    s.Append(h == shell ? "WorkerW" : h == mgr ? "Progman" : "App");
    return s.Length;
}

private static int n;
private static void Must(bool value, string label)
{
    n++;
    if (!value) throw new Exception((modern ? "Raised" : "Classic") + ": " + label);
}

public static int Tests()
{
    foreach (bool m in new bool[] { false, true })
    {
        modern = m;
        fg = m ? mgr : shell;
        style = new IntPtr(unchecked((int)Popup));
        exstyle = new IntPtr((int)AppWindow);
        parent = Nil;
        Must(IsExplorerReady(), "shell ready");
        Must(DesktopActive(), "desktop active");
        Must(!FullscreenApp(), "ignore desktop");
        string err;
        Must(Attach(wall, out err), "attach hidden window");
        Must(IsAttached(wall), "attached over primary with a second monitor at negative X");
        Must(parent == (m ? mgr : background), "correct parent");
        order = false;
        Must(IsAttached(wall), "validate after showing the form");
        Must(!m || order, "wallpaper remains below the icon view");
        fg = (IntPtr)80;
        Must(!DesktopActive(), "another window in foreground");
        Must(FullscreenApp(), "fullscreen app on primary");
        frameHeight = 1395;
        Must(!FullscreenApp(), "maximized window with taskbar");
        frameHeight = 1440;
        dx = 2560;
        Must(!FullscreenApp(), "fullscreen app on secondary");
        dx = 0;
        width = 1024;
        Must(!IsAttached(wall), "display changed");
        width = 2560;
        missing = true;
        Must(!Attach(wall, out err), "fail closed if wallpaper layer unavailable");
        missing = false;
        Must(!Attach(view, out err), "reject foreign HWND");
        fg = wall;
        Must(!FullscreenApp(), "ignore own window");
    }
    return n;
}
}
public static class VerifyDesktopLayer
{
    public static int Tests() { return DesktopLayer.Tests(); }
}
}
'@
$testCode = $head + $stubs
if ($testCode -match 'DllImport|LibraryImport|\bextern\b|user32\.dll|kernel32\.dll') {
    throw 'Unexpected native API in simulated tests. Aborting.'
}
if ($PSVersionTable.PSVersion.Major -ge 7) {
    Add-Type -TypeDefinition $testCode -CompilerOptions '/langversion:7.3'
}
else {
    Add-Type -TypeDefinition $testCode
}
$count = [Helios.VerifyDesktopLayer]::Tests()
if ($count -ne 32) { throw "Unexpected number of checks: $count" }
Write-Output "PASS $count DesktopLayer checks with simulated Windows APIs"
