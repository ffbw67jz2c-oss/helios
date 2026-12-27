// Helios for Windows 11. Both shell surfaces are non-topmost.
// Clicks are received by the tiny gear only, never by a global mouse hook.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Globalization;
using static Helios.UiLanguage;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

namespace Helios
{
    // The desktop and settings views share a single preference, independent of
    // the WebView2 cache. Windows supplies the default until the user chooses.
    internal static class UiLanguage
    {
        internal static string Code { get; private set; } =
            ReadPreference() ?? (CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="ru"?"ru":"en");
        internal static string Tr(string ru,string en){return Code=="ru"?ru:en;}
        private static string PreferenceFile()
        {
            string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if(string.IsNullOrEmpty(local)||!Path.IsPathRooted(local))throw new DirectoryNotFoundException();
            return Path.Combine(local,"HeliosWallpaper","language.txt");
        }
        internal static string ReadPreference()
        {
            try
            {
                string path=PreferenceFile();
                if(!File.Exists(path)||new FileInfo(path).Length>16)return null;
                string text=File.ReadAllText(path).Trim();
                return text=="ru"||text=="en"?text:null;
            }
            catch(Exception){return null;}
        }
        internal static bool SelectLanguage(string code)
        {
            if(code!="ru"&&code!="en")return false;
            Code=code;
            try
            {
                string path=PreferenceFile();
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                if(File.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)return false;
                File.WriteAllText(path,code);
                return true;
            }
            catch(Exception){return false;}
        }
        internal static string SaveWarning {get{return Tr(
            "Не удалось сохранить язык. Выбор действует до перезапуска.",
            "Could not save the language. The selection applies to this session only.");}}
    }

    internal static class Locations
    {
        internal static readonly string AppDir=AppDomain.CurrentDomain.BaseDirectory;
        internal static readonly string Profile=Path.Combine(Environment.GetFolderPath(
            Environment.SpecialFolder.LocalApplicationData),"HeliosWallpaper","WebView2");
        internal static readonly string Site=Path.Combine(AppDir,"site");
        internal static string Name { get { return Tr("Гелиос","Helios"); } }
        internal static readonly string Program=Application.ExecutablePath;
        internal static Rectangle Work { get { return Screen.PrimaryScreen.WorkingArea; } }
        [DllImport("user32.dll")] internal static extern uint GetDpiForSystem();
        internal static int Px(int n){return (int)Math.Round(n*Math.Max(96u,GetDpiForSystem())/96.0);}
    }

    // Shell links are the only auto-start mechanism. Never replace a different app's shortcut.
    internal static class Links
    {
        private const string TitleRu="Гелиос — Солнечная система.lnk";
        private const string TitleEn="Helios — Solar System.lnk";
        private const string SignatureRu="Гелиос • Обои Солнечной системы";
        private const string SignatureEn="Helios • Solar System wallpaper";
        private static string LinkPath(bool startup,bool create)
        {
            var folder=Environment.GetFolderPath(startup?Environment.SpecialFolder.Startup:
                Environment.SpecialFolder.Programs,create?Environment.SpecialFolderOption.Create:
                Environment.SpecialFolderOption.DoNotVerify);
            if (string.IsNullOrEmpty(folder) || !Path.IsPathRooted(folder))
                throw new IOException(Tr("Не найдена папка ярлыков Windows.","The Windows shortcut folder was not found."));
            // Preserve existing names (including v1.1 shortcuts) when switching
            // languages. Never create a second Startup entry for the same app.
            string preferred=Path.Combine(folder,Tr(TitleRu,TitleEn));
            string alternate=Path.Combine(folder,Tr(TitleEn,TitleRu));
            return !File.Exists(preferred)&&File.Exists(alternate)?alternate:preferred;
        }
        private static bool Configure(bool startup, bool? enable)
        {
            string file=LinkPath(startup,enable==true);
            bool exists=File.Exists(file);
            if(!exists && enable!=true)return false;
            if(exists && (File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)
                throw new IOException(Tr("Обнаружен посторонний ярлык.","This shortcut belongs to a different application."));
            Type type=Type.GetTypeFromProgID("WScript.Shell",true);
            dynamic shell=Activator.CreateInstance(type),link=null;
            try
            {
                link=shell.CreateShortcut(file);
                if(exists)
                {
                    string target=(string)link.TargetPath;
                    string description=(string)link.Description;
                    if((description!=SignatureRu && description!=SignatureEn) ||
                       !String.Equals(Path.GetFileName(target),"Helios.exe",StringComparison.OrdinalIgnoreCase))
                        throw new IOException(Tr("Уже есть другой ярлык с именем ","A different shortcut already uses the name ")+Path.GetFileName(file));
                    if(!enable.HasValue)
                        return string.Equals(target,Locations.Program,StringComparison.OrdinalIgnoreCase);
                }
                if(enable==true)
                {
                    link.TargetPath=Locations.Program;
                    link.WorkingDirectory=Locations.AppDir;
                    link.Arguments=startup?"--signin":"--settings";
                    link.Description=Path.GetFileName(file)==TitleRu?SignatureRu:SignatureEn;
                    link.IconLocation=Locations.Program+",0";
                    link.Save();
                    return File.Exists(file);
                }
                if(enable==false && exists)File.Delete(file);
                return false;
            }
            finally
            {
                if(link!=null)Marshal.FinalReleaseComObject((object)link);
                Marshal.FinalReleaseComObject((object)shell);
            }
        }
        internal static bool IsEnabled()
        {
            try { return Configure(true,null); } catch {return false;}
        }
        internal static bool SetStartup(bool on){return Configure(true,on);}
        internal static void Menu(bool on){Configure(false,on);}
    }

    internal class WebSurface : Form
    {
        internal readonly WebView2 View;
        internal readonly bool IsPanel;
        internal WebSurface(bool panel)
        {
            IsPanel=panel;
            Localize();
            AutoScaleMode=AutoScaleMode.None;
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            FormBorderStyle=FormBorderStyle.None;
            BackColor=panel?Color.FromArgb(24,29,38):Color.FromArgb(3,6,11);
            View=new WebView2 { Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor,TabStop=panel };
            Controls.Add(View);
            if(panel)
            {
                PlacePanel(false);
                KeyPreview=true;
                KeyDown+=(s,e)=>{ if(e.KeyCode==Keys.Escape)Close(); };
            }
            else Bounds=Screen.PrimaryScreen.Bounds;
        }
        internal void Localize()
        {
            Text=IsPanel?Tr("Гелиос — настройки","Helios — Settings"):Tr("Гелиос — фон","Helios — Wallpaper");
        }
        internal void PlacePanel(bool left)
        {
            var work=Locations.Work;
            int pad=Locations.Px(14);
            int width=Math.Min(Locations.Px(392),work.Width-2*pad);
            int height=Math.Min(Locations.Px(706),work.Height-2*pad);
            Bounds=new Rectangle(left?work.Left+pad:work.Right-pad-width,work.Top+pad,width,height);
        }
        protected override bool ShowWithoutActivation { get {return !IsPanel;} }
        protected override CreateParams CreateParams {
            get {
                CreateParams p=base.CreateParams;
                p.ExStyle|=0x80; // WS_EX_TOOLWINDOW
                if(!IsPanel)p.ExStyle|=0x08000000; // WS_EX_NOACTIVATE
                return p;
            }
        }
    }

    internal sealed class Gear : Form
    {
        [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
        [DllImport("user32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
        private static extern int GetClassNameW(IntPtr h,System.Text.StringBuilder s,int c);
        private bool hot;
        private readonly ToolTip hint;
        internal Gear(Action open)
        {
            AutoScaleMode=AutoScaleMode.None;
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            FormBorderStyle=FormBorderStyle.None;
            DoubleBuffered=true;
            BackColor=Color.FromArgb(18,24,34);
            Opacity=.52;
            Cursor=Cursors.Hand;
            hint=new ToolTip {InitialDelay=550,ShowAlways=true};
            Localize();
            MouseEnter+=(s,e)=>{hot=true;Opacity=.99;Invalidate();};
            MouseLeave+=(s,e)=>{hot=false;Opacity=.52;Invalidate();};
            MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)open();};
        }
        internal void Localize()
        {
            AccessibleName=Text=Tr("Настройки Гелиоса","Helios settings");
            hint.SetToolTip(this,Text);
        }
        protected override void Dispose(bool disposing)
        {
            if(disposing && hint!=null)hint.Dispose();
            base.Dispose(disposing);
        }
        protected override bool ShowWithoutActivation {get{return true;}}
        protected override CreateParams CreateParams {
            get {var p=base.CreateParams;p.ExStyle|=0x08000080;return p;}
        }
        private static bool OnDesktop(Point p)
        {
            IntPtr window=GetAncestor(WindowFromPoint(p),2);
            var name=new System.Text.StringBuilder(128);
            GetClassNameW(window,name,128);
            return name.ToString()=="WorkerW"||name.ToString()=="Progman";
        }
        internal void UpdateVisibility(bool desktop)
        {
            if(!desktop) {if(Visible)Hide();return;}
            var work=Locations.Work;
            int d=Locations.Px(36),pad=Locations.Px(14);
            var next=new Rectangle(work.Right-pad-d,work.Top+pad,d,d);
            if(WindowState==FormWindowState.Minimized)
            {
                Hide(); WindowState=FormWindowState.Normal;
            }
            if(Bounds!=next)
            {
                Bounds=next;
                using(var shape=new GraphicsPath())
                {
                    shape.AddEllipse(0,0,d,d);
                    var old=Region;
                    Region=new Region(shape);
                    if(old!=null)old.Dispose();
                }
            }
            var point=new Point(next.X+d/2,next.Y+d/2);
            if(Visible && GetAncestor(WindowFromPoint(point),2)==Handle)return;
            if(!OnDesktop(point)){if(Visible)Hide();return;}
            if(!Visible || !IsHandleCreated)Show();
            else {Hide();Show();}
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(ClientSize.Width/36f,ClientSize.Height/36f);
            using(var pen=new Pen(hot?Color.FromArgb(255,202,131):Color.FromArgb(219,226,238),1.45f))
            {
                pen.LineJoin=LineJoin.Round;
                var points=new PointF[32];
                double[] offsets={-.27,-.15,.15,.27};
                for(int i=0;i<points.Length;i++){
                    double t=(i/4)*Math.PI/4+offsets[i%4];
                    double r=(i%4==0||i%4==3)?6.3:8.4;
                    points[i]=new PointF((float)(18+Math.Cos(t)*r),(float)(18+Math.Sin(t)*r));
                }
                g.DrawPolygon(pen,points);
                g.DrawEllipse(pen,15.25f,15.25f,5.5f,5.5f);
            }
        }
    }
}
