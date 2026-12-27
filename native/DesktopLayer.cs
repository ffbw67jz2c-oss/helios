// One primary-monitor wallpaper, called only on the application's UI thread.
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace Helios
{
    internal static class DesktopLayer
    {
        private const int Style = -16, ExStyle = -20;
        private const uint Child = 0x40000000, Popup = 0x80000000, ClipChildren = 0x02000000;
        private const uint ClipSiblings = 0x04000000, OverlappedWindow = 0x00CF0000;
        private const uint AppWindow = 0x40000, Layered = 0x80000, NoRedirection = 0x200000;
        private const uint NoActivate = 0x08000000, ToolWindow = 0x80, Transparent = 0x20;
        private const uint NoSize = 1, NoMove = 2, NoActivation = 0x10, FrameChanged = 0x20, KeepOwners = 0x200;
        private const uint LayerAlpha = 2;
        private static readonly IntPtr Nil = IntPtr.Zero;

        [StructLayout(LayoutKind.Sequential)]
        private struct Rect
        {
            internal int Left, Top, Right, Bottom;
            internal int Width { get { return Right - Left; } }
            internal int Height { get { return Bottom - Top; } }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Point
        {
            internal int X, Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Monitor
        {
            internal int Size;
            internal Rect Bounds, Work;
            internal uint Flags;
        }

        private sealed class Anchor
        {
            internal IntPtr Surface, Manager, View, ViewRoot, Wallpaper, Container;
            internal uint Dpi;
        }

        private static Anchor active;

        private static uint Pid(IntPtr handle)
        {
            uint id;
            return handle != Nil && GetWindowThreadProcessId(handle, out id) != 0 ? id : 0;
        }

        private static uint Bits(IntPtr handle, int key)
        {
            return unchecked((uint)GetWindowLongPtrW(handle, key).ToInt64());
        }

        private static bool WriteBits(IntPtr handle, int key, uint value)
        {
            SetWindowLongPtrW(handle, key, new IntPtr(unchecked((int)value)));
            return Bits(handle, key) == value;
        }

        private static bool Primary(out Rect bounds)
        {
            // The primary monitor always contains the screen point (0,0).
            var info = new Monitor { Size = Marshal.SizeOf(typeof(Monitor)) };
            IntPtr screen = MonitorFromPoint(new Point(), 1 /* MONITOR_DEFAULTTOPRIMARY */);
            bool ok = screen != Nil && GetMonitorInfoW(screen, ref info);
            bounds = info.Bounds;
            return ok && bounds.Width > 0 && bounds.Height > 0;
        }

        private static bool Covers(Rect area, Rect target, int tolerance)
        {
            return area.Left <= target.Left + tolerance && area.Top <= target.Top + tolerance &&
                   area.Right >= target.Right - tolerance && area.Bottom >= target.Bottom - tolerance;
        }

        private static IntPtr Manager()
        {
            IntPtr shell = GetShellWindow();
            IntPtr manager = FindWindowW("Progman", null);
            uint id = Pid(shell);
            return id != 0 && Pid(manager) == id ? manager : Nil;
        }

        internal static bool IsExplorerReady()
        {
            IntPtr manager = Manager();
            return manager != Nil && !IsHungAppWindow(manager);
        }

        private static bool FindLayer(Anchor a, Rect screen)
        {
            uint explorer = Pid(a.Manager);
            if (explorer == 0) return false;
            a.ViewRoot = a.Manager;
            a.View = FindWindowExW(a.Manager, Nil, "SHELLDLL_DefView", null);
            bool raised = (Bits(a.Manager, ExStyle) & NoRedirection) != 0;
            if (a.View == Nil && !raised)
            {
                // Older layouts put the icon view on a top-level WorkerW.
                IntPtr next = Nil;
                for (int n = 0; n < 64 && a.View == Nil; n++)
                {
                    next = FindWindowExW(Nil, next, "WorkerW", null);
                    if (next == Nil) break;
                    if (Pid(next) != explorer) continue;
                    a.ViewRoot = next;
                    a.View = FindWindowExW(next, Nil, "SHELLDLL_DefView", null);
                }
            }
            if (a.View == Nil || Pid(a.View) != explorer) return false;

            // Raised desktop: the icon view and background are siblings inside
            // Progman. Classic desktop: their two hosts are top-level siblings.
            IntPtr searchRoot = raised ? a.Manager : Nil;
            IntPtr after = raised ? a.View : a.ViewRoot;
            for (int n = 0; n < 64; n++)
            {
                after = FindWindowExW(searchRoot, after, "WorkerW", null);
                if (after == Nil) return false;
                Rect area;
                if (Pid(after) != explorer || !IsWindowVisible(after) ||
                    FindWindowExW(after, Nil, "SHELLDLL_DefView", null) != Nil ||
                    !GetWindowRect(after, out area) || !Covers(area, screen, 0)) continue;
                a.Wallpaper = after;
                a.Container = raised ? a.Manager : after;
                return true;
            }
            return false;
        }

        internal static bool Attach(IntPtr hwnd, out string error, bool english = false)
        {
            error = english ? "The wallpaper needs a hidden window owned by this application." : "Для обоев требуется скрытое окно текущего приложения.";
            if (Pid(hwnd) != GetCurrentProcessId() || (Bits(hwnd, Style) & 0x10000000u) != 0)
                return false;
            var a = new Anchor { Surface = hwnd, Manager = Manager() };
            Rect target;
            error = english ? "The Windows desktop is not ready yet." : "Рабочий стол Windows ещё не готов.";
            if (a.Manager == Nil || IsHungAppWindow(a.Manager) || !Primary(out target)) return false;

            // The only request sent to Explorer. No changes to shell window
            // styles, wallpaper configuration, icon visibility or z-order.
            UIntPtr ignored;
            if (SendMessageTimeoutW(a.Manager, 0x052C, new UIntPtr(13u), new IntPtr(1),
                                    0x23 /* BLOCK | ABORTIFHUNG | ERRORONEXIT */, 1000, out ignored) == Nil)
                return false;
            error = english ? "No wallpaper layer was found behind the desktop icons." : "Не найден доступный слой фона за значками Windows.";
            if (!FindLayer(a, target) || IsHungAppWindow(a.Container)) return false;

            bool raised = a.Container == a.Manager;
            uint style = (Bits(hwnd, Style) & ~(Popup | OverlappedWindow)) | Child | ClipChildren | ClipSiblings;
            uint ex = (Bits(hwnd, ExStyle) & ~(AppWindow | NoRedirection)) | NoActivate | ToolWindow;
            if (raised) ex |= Layered | Transparent;
            error = english ? "Could not prepare the wallpaper window." : "Не удалось подготовить окно фонового слоя.";
            if (!WriteBits(hwnd, Style, style) || !WriteBits(hwnd, ExStyle, ex)) return false;
            if (raised && !SetLayeredWindowAttributes(hwnd, 0, 255, LayerAlpha)) return false;

            error = english ? "Windows could not place the wallpaper behind desktop icons." : "Windows не разрешила разместить фон за значками.";
            // An unowned top-level HWND legitimately has a null previous parent.
            SetParent(hwnd, a.Container);
            if (GetParent(hwnd) != a.Container) return false;
            // Mapping a rectangle accounts for right-to-left desktop layouts.
            // Zero displacement is common. Check the actual result in Valid().
            Rect local = target;
            MapWindowPoints(Nil, a.Container, ref local, 2);
            if (!SetWindowPos(hwnd, raised ? a.View : Nil, local.Left, local.Top,
                              target.Width, target.Height, NoActivation | FrameChanged | KeepOwners))
                return false;
            a.Dpi = GetDpiForWindow(hwnd);
            if (!Valid(a, target)) return false;
            active = a;
            error = null;
            return true;
        }

        // Check relative sibling order without touching other applications.
        private static bool Below(IntPtr upper, IntPtr lower)
        {
            for (int n = 0; n < 64 && lower != Nil; n++)
            {
                lower = GetWindow(lower, 3 /* GW_HWNDPREV */);
                if (lower == upper) return true;
            }
            return false;
        }

        private static bool Valid(Anchor a, Rect target)
        {
            Rect actual;
            if (a.Manager != Manager() || Pid(a.Surface) != GetCurrentProcessId() ||
                GetParent(a.Surface) != a.Container || (Bits(a.Surface, Style) & Child) == 0 ||
                FindWindowExW(a.ViewRoot, Nil, "SHELLDLL_DefView", null) != a.View ||
                !IsWindowVisible(a.Wallpaper) ||
                Pid(a.Wallpaper) != Pid(a.Manager) || GetDpiForWindow(a.Surface) != a.Dpi ||
                !GetWindowRect(a.Surface, out actual) || !Covers(actual, target, 0) ||
                !Covers(target, actual, 0)) return false;
            if (a.Container != a.Manager)
                return FindWindowExW(a.Wallpaper, Nil, "SHELLDLL_DefView", null) == Nil;

            if (a.ViewRoot != a.Manager || GetParent(a.Wallpaper) != a.Manager ||
                !Below(a.View, a.Wallpaper)) return false;
            if (Below(a.View, a.Surface) && Below(a.Surface, a.Wallpaper)) return true;

            // ShowWindow can raise a child. Re-seat our own HWND only when the
            // shell still has the same parent, icon view and background order.
            return SetWindowPos(a.Surface, a.View, 0, 0, 0, 0, NoMove | NoSize | NoActivation | KeepOwners) &&
                   Below(a.View, a.Surface) && Below(a.Surface, a.Wallpaper);
        }

        internal static bool IsAttached(IntPtr hwnd)
        {
            Rect bounds;
            var a = active;
            return a != null && a.Surface == hwnd && Primary(out bounds) && Valid(a, bounds);
        }

        private static string Class(IntPtr handle)
        {
            var name = new StringBuilder(128);
            return GetClassNameW(handle, name, name.Capacity) > 0 ? name.ToString() : "";
        }

        internal static bool DesktopActive()
        {
            IntPtr front = GetForegroundWindow();
            if (front == Nil) return false;
            IntPtr manager = Manager();
            if (manager == Nil) return false;
            if (front == manager) return true;
            return Pid(front) == Pid(manager) && Class(front) == "WorkerW" &&
                   FindWindowExW(front, Nil, "SHELLDLL_DefView", null) != Nil;
        }

        internal static bool FullscreenApp()
        {
            IntPtr front = GetForegroundWindow();
            uint id = Pid(front);
            if (id == 0 || id == GetCurrentProcessId() || IsIconic(front) ||
                !IsWindowVisible(front)) return false;
            switch (Class(front))
            {
                case "Progman":
                case "WorkerW":
                case "Shell_TrayWnd":
                case "Shell_SecondaryTrayWnd":
                    return false;
            }
            // A maximized window normally leaves room for the taskbar or title
            // bar. Compare the client area (not invisible resize borders).
            Rect screen, area;
            if (!Primary(out screen) || !GetClientRect(front, out area)) return false;
            MapWindowPoints(front, Nil, ref area, 2);
            return Pid(front) == id && Covers(area, screen, 1);
        }

        private const string U = "user32.dll";
        [DllImport("kernel32.dll")] private static extern uint GetCurrentProcessId();
        [DllImport(U)] private static extern IntPtr GetShellWindow();
        [DllImport(U)] private static extern IntPtr GetForegroundWindow();
        [DllImport(U)] private static extern IntPtr GetParent(IntPtr hwnd);
        [DllImport(U)] private static extern IntPtr SetParent(IntPtr hwnd, IntPtr parent);
        [DllImport(U)] private static extern IntPtr GetWindow(IntPtr hwnd, uint command);
        [DllImport(U)] private static extern uint GetDpiForWindow(IntPtr hwnd);
        [DllImport(U)] private static extern bool IsIconic(IntPtr hwnd);
        [DllImport(U)] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport(U)] private static extern bool IsHungAppWindow(IntPtr hwnd);
        [DllImport(U)] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint id);
        [DllImport(U)] private static extern int MapWindowPoints(IntPtr from, IntPtr to, ref Rect r, uint count);
        [DllImport(U)] private static extern bool GetWindowRect(IntPtr hwnd, out Rect r);
        [DllImport(U)] private static extern bool GetClientRect(IntPtr hwnd, out Rect r);
        [DllImport(U)] private static extern IntPtr MonitorFromPoint(Point point, uint flags);
        [DllImport(U, ExactSpelling = true)] private static extern bool GetMonitorInfoW(IntPtr monitor, ref Monitor info);
        [DllImport(U, ExactSpelling = true)] private static extern IntPtr GetWindowLongPtrW(IntPtr hwnd, int index);
        [DllImport(U, ExactSpelling = true)] private static extern IntPtr SetWindowLongPtrW(IntPtr hwnd, int index, IntPtr value);
        [DllImport(U, ExactSpelling = true)] private static extern IntPtr SendMessageTimeoutW(IntPtr hwnd, uint msg, UIntPtr w, IntPtr l, uint flags, uint timeout, out UIntPtr result);
        [DllImport(U)] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport(U)] private static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint color, byte alpha, uint flags);
        [DllImport(U, CharSet = CharSet.Unicode, ExactSpelling = true)] private static extern IntPtr FindWindowW(string name, string title);
        [DllImport(U, CharSet = CharSet.Unicode, ExactSpelling = true)] private static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string name, string title);
        [DllImport(U, CharSet = CharSet.Unicode, ExactSpelling = true)] private static extern int GetClassNameW(IntPtr hwnd, StringBuilder value, int size);
    }
}
