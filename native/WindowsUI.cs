// Helios for Windows 11. Both shell surfaces are non-topmost.
// Clicks are received by the tiny gear only, never by a global mouse hook.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

namespace Helios
{
    internal static class Locations
    {
        internal static readonly string AppDir=AppDomain.CurrentDomain.BaseDirectory;
        internal static readonly string Profile=Path.Combine(Environment.GetFolderPath(
            Environment.SpecialFolder.LocalApplicationData),"HeliosWallpaper","WebView2");
        internal static readonly string Site=Path.Combine(AppDir,"site");
        internal const string Name="Гелиос";
        internal static readonly string Program=Application.ExecutablePath;
        internal static Rectangle Work { get { return Screen.PrimaryScreen.WorkingArea; } }
        [DllImport("user32.dll")] internal static extern uint GetDpiForSystem();
        internal static int Px(int n){return (int)Math.Round(n*Math.Max(96u,GetDpiForSystem())/96.0);}
    }

    // Shell links are the only auto-start mechanism. Never replace a different app's shortcut.
    internal static class Links
    {
        private const string Title="Гелиос — Солнечная система.lnk";
        private const string Signature="Гелиос • Обои Солнечной системы";
        private static string LinkPath(bool startup,bool create)
        {
            var folder=Environment.GetFolderPath(startup?Environment.SpecialFolder.Startup:
                Environment.SpecialFolder.Programs,create?Environment.SpecialFolderOption.Create:
                Environment.SpecialFolderOption.DoNotVerify);
            if (string.IsNullOrEmpty(folder) || !Path.IsPathRooted(folder))
                throw new IOException("Не найдена папка ярлыков Windows.");
            return Path.Combine(folder, Title);
        }
        private static bool Configure(bool startup, bool? enable)
        {
            string file=LinkPath(startup,enable==true);
            bool exists=File.Exists(file);
            if(!exists && enable!=true)return false;
            if(exists && (File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)
                throw new IOException("Обнаружен посторонний ярлык.");
            Type type=Type.GetTypeFromProgID("WScript.Shell",true);
            dynamic shell=Activator.CreateInstance(type),link=null;
            try
            {
                link=shell.CreateShortcut(file);
                if(exists)
                {
                    string target=(string)link.TargetPath;
                    if((string)link.Description!=Signature ||
                       !String.Equals(Path.GetFileName(target),"Helios.exe",StringComparison.OrdinalIgnoreCase))
                        throw new IOException("Уже есть другой ярлык с именем "+Title);
                    if(!enable.HasValue)
                        return string.Equals(target,Locations.Program,StringComparison.OrdinalIgnoreCase);
                }
                if(enable==true)
                {
                    link.TargetPath=Locations.Program;
                    link.WorkingDirectory=Locations.AppDir;
                    link.Arguments=startup?"--signin":"--settings";
                    link.Description=Signature;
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
            Text=panel?"Гелиос — настройки":"Гелиос — фон";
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
            Text="Настройки Гелиоса";
            AccessibleName=Text;
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            FormBorderStyle=FormBorderStyle.None;
            DoubleBuffered=true;
            BackColor=Color.FromArgb(18,24,34);
            Opacity=.52;
            Cursor=Cursors.Hand;
            hint=new ToolTip {InitialDelay=550,ShowAlways=true};
            hint.SetToolTip(this,Text);
            MouseEnter+=(s,e)=>{hot=true;Opacity=.99;Invalidate();};
            MouseLeave+=(s,e)=>{hot=false;Opacity=.52;Invalidate();};
            MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)open();};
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
