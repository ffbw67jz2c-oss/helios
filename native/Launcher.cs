// Helios-Setup.exe • Windows 11 x64, .NET Framework 4.8.
// The host owns the desktop, shortcuts and settings. This program only deploys
// an embedded build under LocalAppData and starts its verified executable.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Гелиос • Установка")]
[assembly: AssemblyProduct("Гелиос")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace Helios.Installer
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var form = new SetupForm()) Application.Run(form);
        }
    }

    internal static class Deployment
    {
        private const long MaxBytes = 256L * 1024 * 1024;
        private static readonly string[] RootFiles = {
            "Helios.exe", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll",
            "WebView2Loader.dll", "WebView2-LICENSE.txt", "WebView2-NOTICE.txt"
        };
        private static readonly Regex DeviceName = new Regex(
            @"^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static string Install()
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrEmpty(local) || !Path.IsPathRooted(local) ||
                new DriveInfo(Path.GetPathRoot(local)).DriveType != DriveType.Fixed)
                throw new IOException("Для установки нужна локальная папка профиля Windows.");

            using (Stream data = Assembly.GetExecutingAssembly().GetManifestResourceStream("Helios.Payload"))
                return Prepare(data, local);
        }

        // Separate from launching so the entire matching and deployment path can
        // be exercised using a fixture without running any payload code.
        internal static string Prepare(Stream data, string local)
        {
            if (data == null || !data.CanSeek || data.Length < 1 || data.Length > MaxBytes)
                throw BadPackage();
            string build;
            using (var sha = SHA256.Create())
            {
                data.Position = 0;
                build = BitConverter.ToString(sha.ComputeHash(data), 0, 8).Replace("-", "").ToLowerInvariant();
                data.Position = 0;
            }

            using (var zip = new ZipArchive(data, ZipArchiveMode.Read, true))
            {
                var files = Validate(zip);
                for (var dir = new DirectoryInfo(local); dir != null; dir = dir.Parent)
                    CheckDirectory(dir.FullName);

                string desktop = EnsureChild(EnsureChild(local, "HeliosWallpaper"), "Desktop");
                string target = Path.Combine(desktop, build);
                if (!Directory.Exists(target))
                {
                    // A fresh sibling on the same volume lets us publish the complete
                    // build in one rename. CreateNew and Move both refuse replacement.
                    string stage = EnsureChild(desktop, ".install-" + Guid.NewGuid().ToString("N"));
                    foreach (var pair in files)
                    {
                        string[] parts = pair.Key.Split('/');
                        string parent = stage;
                        for (int i = 0; i < parts.Length - 1; ++i)
                            parent = EnsureChild(parent, parts[i]);
                        CheckDirectory(parent);
                        using (Stream source = pair.Value.Open())
                        using (var output = new FileStream(Path.Combine(parent, parts.Last()),
                            FileMode.CreateNew, FileAccess.Write, FileShare.None))
                            CopyExactly(source, output, pair.Value.Length);
                    }
                    CheckDirectory(desktop);
                    CheckDirectory(stage);
                    Directory.Move(stage, target);
                }

                // Check the entire contents on first install AND on every reuse.
                // An unexpected DLL or changed file is a conflict, never overwritten.
                CheckDirectory(desktop);
                VerifyTree(target, files);
                return Path.Combine(target, "Helios.exe");
            }
        }

        private static Dictionary<string, ZipArchiveEntry> Validate(ZipArchive zip)
        {
            if (zip.Entries.Count > 2048) throw BadPackage();
            var files = new Dictionary<string, ZipArchiveEntry>(StringComparer.OrdinalIgnoreCase);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var dirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            long remaining = MaxBytes;
            foreach (var entry in zip.Entries)
            {
                string name = entry.FullName;
                bool directory = name.EndsWith("/", StringComparison.Ordinal);
                if (directory) name = name.Substring(0, name.Length - 1);
                int type = (entry.ExternalAttributes >> 16) & 0xF000;
                if ((entry.ExternalAttributes & (int)FileAttributes.ReparsePoint) != 0 ||
                    (type != 0 && type != (directory ? 0x4000 : 0x8000)) ||
                    entry.Length < 0 || entry.Length > remaining || name.Length > 200 ||
                    !seen.Add(name)) throw BadPackage();
                remaining -= entry.Length;

                // Only canonical portable names. Excludes drives, streams, alternate
                // separators, empty path components, dot segments and device names.
                string[] parts = name.Split('/');
                if (parts.Length > 12) throw BadPackage();
                foreach (string part in parts)
                    if (!Regex.IsMatch(part, @"\A[A-Za-z0-9_.-]+\z") ||
                        part.EndsWith(".", StringComparison.Ordinal) || DeviceName.IsMatch(part))
                        throw BadPackage();

                if (parts[0] != "site")
                {
                    if (directory || !RootFiles.Contains(name)) throw BadPackage();
                }
                else if (parts.Length == 1 && !directory) throw BadPackage();

                for (int i = 1; i < parts.Length; ++i) dirs.Add(string.Join("/", parts, 0, i));
                if (directory)
                {
                    if (entry.Length != 0) throw BadPackage();
                    continue;
                }
                files.Add(name, entry);
            }
            if (dirs.Any(files.ContainsKey)) throw BadPackage();
            foreach (string key in RootFiles.Concat(new[] { "site/index.html", "site/controls.html" }))
                if (!files.ContainsKey(key) || files[key].Length == 0) throw BadPackage();
            return files;
        }

        private static void CheckDirectory(string path)
        {
            var attrs = File.GetAttributes(path);
            if ((attrs & FileAttributes.Directory) == 0 || (attrs & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Ожидалась обычная локальная папка. Проверьте путь\n" + path);
        }

        private static string EnsureChild(string parent, string name)
        {
            CheckDirectory(parent);
            string child = Path.Combine(parent, name);
            Directory.CreateDirectory(child);
            CheckDirectory(child);
            return child;
        }

        private static void CopyExactly(Stream source, Stream output, long size)
        {
            byte[] buffer = new byte[65536];
            int count;
            while ((count = source.Read(buffer, 0, buffer.Length)) != 0)
            {
                if (count > size) throw BadPackage();
                output.Write(buffer, 0, count);
                size -= count;
            }
            if (size != 0) throw BadPackage();
        }

        private static void VerifyTree(string root, Dictionary<string, ZipArchiveEntry> files)
        {
            var remaining = new Dictionary<string, ZipArchiveEntry>(files, StringComparer.OrdinalIgnoreCase);
            var folders = new Stack<string>();
            folders.Push(root);
            byte[] expected = new byte[65536], actual = new byte[65536];
            while (folders.Count > 0)
            {
                string dir = folders.Pop();
                CheckDirectory(dir);
                foreach (string path in Directory.EnumerateFileSystemEntries(dir))
                {
                    string key = path.Substring(root.Length + 1).Replace(Path.DirectorySeparatorChar, '/');
                    FileAttributes attrs = File.GetAttributes(path);
                    if ((attrs & FileAttributes.ReparsePoint) != 0) throw Conflict(root);
                    if ((attrs & FileAttributes.Directory) != 0)
                    {
                        if (!files.Keys.Any(k => k.StartsWith(key + "/", StringComparison.OrdinalIgnoreCase)))
                            throw Conflict(root);
                        folders.Push(path);
                        continue;
                    }
                    ZipArchiveEntry entry;
                    if (!remaining.TryGetValue(key, out entry)) throw Conflict(root);
                    using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
                    using (var source = entry.Open())
                    {
                        if (file.Length != entry.Length) throw Conflict(root);
                        int count;
                        while ((count = source.Read(expected, 0, expected.Length)) != 0)
                        {
                            int read = 0;
                            while (read < count)
                            {
                                int got = file.Read(actual, read, count - read);
                                if (got == 0) throw Conflict(root);
                                read += got;
                            }
                            for (int i = 0; i < count; ++i)
                                if (actual[i] != expected[i]) throw Conflict(root);
                        }
                        if (file.Position != file.Length) throw Conflict(root);
                    }
                    remaining.Remove(key);
                }
            }
            if (remaining.Count != 0) throw Conflict(root);
        }

        private static InvalidDataException BadPackage()
        {
            return new InvalidDataException("Проверьте целостность установщика Helios-Setup.exe.");
        }

        private static IOException Conflict(string path)
        {
            return new IOException("Состав папки отличается от установщика. Файлы оставлены на месте. " +
                "Закройте «Гелиос», перенесите эту папку в безопасное место и повторите установку.\n\n" + path);
        }
    }

    internal sealed class SetupForm : Form
    {
        private static readonly Color Ink = Color.FromArgb(241, 244, 250);
        private static readonly Color Muted = Color.FromArgb(179, 189, 205);
        private static readonly Color Amber = Color.FromArgb(247, 190, 113);
        private readonly CheckBox startup;
        private readonly Button install, cancel;
        private bool busy;

        internal SetupForm()
        {
            SuspendLayout();
            Text = "Гелиос · Установка";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Color.FromArgb(17, 22, 32);
            ForeColor = Ink;
            Font = new Font("Segoe UI", 10.25f);
            AutoScaleMode = AutoScaleMode.Dpi;
            AutoScaleDimensions = new SizeF(96, 96);
            ClientSize = new Size(552, 406);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            DoubleBuffered = true;

            var banner = new OrbitBanner { Bounds = new Rectangle(0, 0, 552, 116) };
            Controls.Add(banner);
            banner.Controls.Add(Caption("Гелиос", 26, 19, 255, 47, 24f, Ink, FontStyle.Bold));
            banner.Controls.Add(Caption("Солнечная система в реальном времени", 29, 68, 308, 32, 10f, Amber));
            Controls.Add(Caption("Живые обои появятся за значками на основном экране.\nТема и цвета Windows останутся прежними.",
                28, 137, 497, 46, 10.5f, Ink));
            Controls.Add(Caption("Для настройки нажмите на шестерёнку справа вверху.\n" +
                "Для выхода щёлкните правой кнопкой по значку «Гелиос»\nрядом с часами и выберите «Выход».",
                28, 188, 497, 69, 10.25f, Muted));

            startup = new CheckBox {
                Text = "Запускать «Гелиос» при входе в Windows",
                Bounds = new Rectangle(31, 260, 488, 29),
                Checked = true, TabIndex = 0, Cursor = Cursors.Hand, ForeColor = Ink
            };
            Controls.Add(startup);
            bool lively = IsLivelyRunning();
            Controls.Add(Caption(lively
                ? "Lively уже открыт. Отключите в нём обои на основном экране."
                : "Установка только для вашей учётной записи.",
                28, 294, 497, 32, 9.5f, lively ? Amber : Muted));

            cancel = new Button {
                Text = "Отмена", Bounds = new Rectangle(172, 338, 115, 42),
                FlatStyle = FlatStyle.Flat, ForeColor = Ink, BackColor = BackColor,
                Cursor = Cursors.Hand, TabIndex = 2, DialogResult = DialogResult.Cancel
            };
            cancel.FlatAppearance.BorderColor = Color.FromArgb(76, 85, 101);
            cancel.FlatAppearance.MouseOverBackColor = Color.FromArgb(34, 41, 54);
            cancel.Click += (sender, args) => Close();
            install = new Button {
                Text = "Установить и запустить", Bounds = new Rectangle(300, 338, 221, 42),
                FlatStyle = FlatStyle.Flat, BackColor = Amber, ForeColor = Color.FromArgb(29, 22, 14),
                Font = new Font("Segoe UI", 10f, FontStyle.Bold), Cursor = Cursors.Hand, TabIndex = 1
            };
            install.FlatAppearance.BorderSize = 0;
            install.FlatAppearance.MouseOverBackColor = Color.FromArgb(255, 207, 142);
            install.FlatAppearance.MouseDownBackColor = Color.FromArgb(228, 163, 83);
            install.Click += InstallClicked;
            Controls.Add(install);
            Controls.Add(cancel);
            AcceptButton = install;
            CancelButton = cancel;
            ActiveControl = install;
            ResumeLayout(false);
        }

        private static Label Caption(string text, int x, int y, int width, int height,
            float points, Color color, FontStyle style = FontStyle.Regular)
        {
            return new Label {
                Text = text, AutoSize = false, Bounds = new Rectangle(x, y, width, height),
                Font = new Font("Segoe UI", points, style), ForeColor = color,
                BackColor = Color.Transparent, UseMnemonic = false
            };
        }

        private static bool IsLivelyRunning()
        {
            try
            {
                using (var thisProcess = Process.GetCurrentProcess())
                {
                    var apps = Process.GetProcessesByName("Lively");
                    try { return apps.Any(app => app.SessionId == thisProcess.SessionId); }
                    finally { foreach (var app in apps) app.Dispose(); }
                }
            }
            catch { return false; } // This hint is optional.
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
            base.OnFormClosing(e);
        }

        private async void InstallClicked(object sender, EventArgs e)
        {
            if (busy) return;
            busy = true;
            bool auto = startup.Checked;
            install.Enabled = cancel.Enabled = startup.Enabled = false;
            install.Text = "Проверка файлов…";
            UseWaitCursor = true;
            try
            {
                string exe = await Task.Run((Func<string>)Deployment.Install);
                var info = new ProcessStartInfo {
                    FileName = exe, WorkingDirectory = Path.GetDirectoryName(exe),
                    Arguments = auto ? "--setup --autostart" : "--setup --manual",
                    UseShellExecute = false
                };
                using (var child = Process.Start(info))
                    if (child == null) throw new IOException("Windows не запустила приложение.");
                busy = false;
                Close();
            }
            catch (Exception error)
            {
                busy = false;
                UseWaitCursor = false;
                install.Text = "Установить и запустить";
                install.Enabled = cancel.Enabled = startup.Enabled = true;
                MessageBox.Show(this, "Не удалось запустить «Гелиос».\n\n" + error.Message,
                    Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
    }

    // An original miniature orbital illustration, scaled with the WinForms header.
    internal sealed class OrbitBanner : Panel
    {
        internal OrbitBanner()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            BackColor = Color.FromArgb(9, 14, 23);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            var saved = g.Save();
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.ScaleTransform(Width / 552f, Height / 116f);
            var stars = new Random(217);
            using (var star = new SolidBrush(Color.FromArgb(117, 207, 220, 244)))
            {
                for (int i = 0; i < 64; ++i)
                {
                    float d = i % 9 == 0 ? 1.8f : 1f;
                    g.FillEllipse(star, stars.Next(300, 552), stars.Next(116), d, d);
                }
            }
            g.TranslateTransform(438, 57);
            g.RotateTransform(-27);
            using (var haze = new GraphicsPath())
            {
                haze.AddEllipse(-79, -79, 158, 158);
                using (var glow = new PathGradientBrush(haze))
                {
                    glow.CenterColor = Color.FromArgb(150, 236, 133, 34);
                    glow.SurroundColors = new[] { Color.FromArgb(0, 252, 143, 50) };
                    g.FillPath(glow, haze);
                }
            }
            using (var ring = new Pen(Color.FromArgb(122, 200, 155, 101), 1f))
            {
                foreach (float r in new[] { 40f, 68f, 100f, 134f })
                    g.DrawEllipse(ring, -r, -r * .56f, 2 * r, r * 1.12f);
            }
            using (var sun = new LinearGradientBrush(new Rectangle(-15, -15, 30, 30),
                Color.FromArgb(255, 245, 188), Color.FromArgb(255, 147, 32), 90f))
                g.FillEllipse(sun, -14, -14, 28, 28);
            Planet(g, 40, 145, 2.5f, Color.FromArgb(251, 221, 174));
            Planet(g, 68, 45, 4f, Color.FromArgb(116, 173, 220));
            Planet(g, 100, 10, 5f, Color.FromArgb(217, 134, 92));
            Planet(g, 134, 201, 7f, Color.FromArgb(236, 191, 131));
            g.Restore(saved);
        }

        private static void Planet(Graphics g, float orbit, double angle, float radius, Color color)
        {
            double a = angle * Math.PI / 180;
            float x = orbit * (float)Math.Cos(a), y = .56f * orbit * (float)Math.Sin(a);
            using (var ball = new SolidBrush(color))
                g.FillEllipse(ball, x - radius, y - radius, radius * 2, radius * 2);
        }
    }
}
