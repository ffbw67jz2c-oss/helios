using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Timer=System.Windows.Forms.Timer;
using static Helios.UiLanguage;

[assembly:System.Reflection.AssemblyTitle("Гелиос")]
[assembly:System.Reflection.AssemblyDescription("Солнечная система в реальном времени")]
[assembly:System.Reflection.AssemblyVersion("1.2.0.0")]

namespace Helios
{
    internal static class Program
    {
        internal const string Instance=@"Local\HeliosWallpaper.v2.";
        [STAThread] private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string requested=args.LastOrDefault(arg=>arg=="--lang=ru"||arg=="--lang=en");
            if(requested!=null && !SelectLanguage(requested.Substring(7)))
                MessageBox.Show(SaveWarning,Locations.Name,MessageBoxButtons.OK,MessageBoxIcon.Warning);
            bool first;
            using(var mutex=new Mutex(true,Instance+"Session",out first))
            {
                if(!first)
                {
                    if(args.Contains("--signin"))return;
                    try
                    {
                        string action=args.Contains("--setup")?(args.Contains("--autostart")?"Auto":"Manual"):"Options";
                        using(var wake=EventWaitHandle.OpenExisting(Instance+action))wake.Set();
                    }
                    catch(Exception){MessageBox.Show(Tr("Гелиос уже запускается. Попробуйте открыть настройки через значок рядом с часами.",
                        "Helios is starting. Try opening settings from the icon next to the clock."),Locations.Name);}
                    return;
                }
                try
                {
                    CoreWebView2Environment.SetLoaderDllFolderPath(Locations.AppDir);
                    if(string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()))
                        throw new WebView2RuntimeNotFoundException();
                    using(var host=new Host(args))Application.Run(host);
                }
                catch(WebView2RuntimeNotFoundException)
                {
                    if(MessageBox.Show(Tr("Для обоев нужна среда Microsoft Edge WebView2 Runtime x64. Открыть официальную страницу Microsoft? После установки запустите Гелиос снова.",
                        "Helios requires Microsoft Edge WebView2 Runtime for x64. Open the Microsoft download page? Start Helios again after installation."),
                        Locations.Name,MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes)
                        Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/"){UseShellExecute=true});
                }
                catch(Exception ex){MessageBox.Show(Tr("Гелиос не запущен.\n\n","Helios could not start.\n\n")+ex.Message,Locations.Name,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
                finally {mutex.ReleaseMutex();}
            }
        }
    }

    internal sealed class Host : ApplicationContext
    {
        private const string Domain="helios.invalid";
        private const string Origin="https://"+Domain+"/";
        private readonly Timer tick=new Timer{Interval=300};
        private readonly Stopwatch uptime=Stopwatch.StartNew();
        private readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=4096};
        private readonly Control dispatch=new Control();
        private readonly Gear gear;
        private readonly NotifyIcon tray;
        private readonly ToolStripMenuItem startup,freeze,settings,restart,disable,exit;
        private readonly ContextMenuStrip menu=new ContextMenuStrip();
        private readonly EventWaitHandle options=new EventWaitHandle(false,EventResetMode.AutoReset,Program.Instance+"Options");
        private readonly EventWaitHandle auto=new EventWaitHandle(false,EventResetMode.AutoReset,Program.Instance+"Auto");
        private readonly EventWaitHandle manual=new EventWaitHandle(false,EventResetMode.AutoReset,Program.Instance+"Manual");
        private readonly Icon icon;
        private WebSurface wallpaper,panel;
        private CoreWebView2Environment environment;
        private bool busy,ready,ending,paused,locked,sleeping,left,panelReady,openWhenReady;
        private bool? install,playing;
        private long retryAt,startedAt,nextCheck;
        private int failures;
        private string problem="",queuedLanguage;
        internal Host(string[] args)
        {
            dispatch.CreateControl();
            icon=Icon.ExtractAssociatedIcon(Locations.Program);
            if(args.Contains("--setup"))install=args.Contains("--autostart");
            openWhenReady=args.Contains("--settings");
            gear=new Gear(OpenPanel);
            settings=new ToolStripMenuItem("",null,(s,e)=>OpenPanel());
            freeze=new ToolStripMenuItem("",null,(s,e)=>{
                paused=!paused;
                UpdatePauseLabel();
                UpdatePlayback();
            });
            startup=new ToolStripMenuItem("",null,(s,e)=>SetStartup(!Links.IsEnabled()));
            startup.Checked=Links.IsEnabled();
            restart=new ToolStripMenuItem("",null,(s,e)=>Restart());
            disable=new ToolStripMenuItem("",null,(s,e)=>Disable());
            exit=new ToolStripMenuItem("",null,(s,e)=>ExitThread());
            menu.Items.AddRange(new ToolStripItem[]{settings,freeze,startup,restart,new ToolStripSeparator(),disable,exit});
            tray=new NotifyIcon{Icon=icon,ContextMenuStrip=menu};
            Localize();
            tray.Visible=true;
            tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)OpenPanel();};
            tick.Tick+=Check;
            SystemEvents.SessionSwitch+=Session;
            SystemEvents.PowerModeChanged+=Power;
            SystemEvents.DisplaySettingsChanged+=DisplayChanged;
            SystemEvents.SessionEnding+=Shutdown;
            tick.Start();
        }
        private void UpdatePauseLabel()
        {
            freeze.Text=paused?Tr("Продолжить","Resume"):Tr("Приостановить","Pause");
        }
        private void UpdateTrayLabel()
        {
            if(failures>=6)tray.Text=Tr("Гелиос · не удалось запустить","Helios · Startup failed");
            else if(!ready)tray.Text=Tr("Гелиос · запуск","Helios · Starting");
            else tray.Text=playing==false?Tr("Гелиос · пауза","Helios · Paused"):
                Tr("Гелиос · Солнечная система","Helios · Solar System");
        }
        private void Localize()
        {
            settings.Text=Tr("Настройки Гелиоса","Helios settings");
            UpdatePauseLabel();
            startup.Text=Tr("Запускать при входе в Windows","Start with Windows");
            restart.Text=Tr("Перезапустить обои","Restart wallpaper");
            disable.Text=Tr("Отключить и убрать ярлыки…","Stop and remove shortcuts…");
            exit.Text=Tr("Выход","Exit");
            gear.Localize();
            panel?.Localize();
            wallpaper?.Localize();
            UpdateTrayLabel();
        }
        private void SetLanguage(string code)
        {
            if((code!="ru"&&code!="en")||code==UiLanguage.Code)return;
            bool saved=SelectLanguage(code);
            Localize();
            if(!saved)Notify(SaveWarning);
        }
        private void ApplyRequestedLanguage()
        {
            // A second invocation can select a language while this instance
            // is still loading. Wait for the wallpaper's message listener.
            if(!ready || queuedLanguage==null)return;
            string requested=queuedLanguage;
            queuedLanguage=null;
            if(requested==UiLanguage.Code)return;
            SetLanguage(requested);
            Send(wallpaper,"{\"type\":\"edit\",\"key\":\"lang\",\"value\":\""+UiLanguage.Code+"\"}");
        }
        private void Later(Action work)
        {
            if(!ending && dispatch.IsHandleCreated)try{
                dispatch.BeginInvoke((Action)(()=>{if(!ending)work();}));
            }catch(InvalidOperationException){}
        }
        private void Session(object sender,SessionSwitchEventArgs e)
        {
            if(e.Reason==SessionSwitchReason.SessionLock || e.Reason==SessionSwitchReason.SessionUnlock)
                Later(()=>{locked=e.Reason==SessionSwitchReason.SessionLock;UpdatePlayback();});
        }
        private void Power(object sender,PowerModeChangedEventArgs e)
        {
            if(e.Mode==PowerModes.StatusChange)return;
            Later(()=>{sleeping=e.Mode==PowerModes.Suspend;UpdatePlayback();nextCheck=0;});
        }
        private void DisplayChanged(object sender,EventArgs e){Later(()=>{nextCheck=0;panel?.PlacePanel(left);});}
        private void Shutdown(object sender,SessionEndingEventArgs e){Later(ExitThread);}
        private void Notify(string message)
        {
            if(ending)return;
            tray.ShowBalloonTip(6000,Locations.Name,message,ToolTipIcon.Info);
        }
        private void SetStartup(bool on)
        {
            try {startup.Checked=Links.SetStartup(on);}
            catch(Exception ex){MessageBox.Show(Tr("Не удалось изменить автозапуск.\n","Could not change the startup setting.\n")+ex.Message,Locations.Name);}
        }
        private void Installed()
        {
            if(!install.HasValue)return;
            bool on=install.Value;install=null;
            try {Links.Menu(true);}
            catch(Exception ex){Notify(Tr("Не удалось создать ярлык в меню «Пуск». ","Could not create the Start menu shortcut. ")+ex.Message);}
            SetStartup(on);
            Notify(Tr("Обои запущены. Нажмите Win+D и откройте шестерёнку справа вверху. Настройки также доступны через значок рядом с часами.",
                        "Your wallpaper is running. Press Win+D and click the gear at the top right, or click the Helios icon next to the clock."));
        }
        private void Disable()
        {
            if(MessageBox.Show(Tr("Остановить обои и убрать ярлыки Гелиоса из автозагрузки и меню «Пуск»?\n\nОткроется папка с программой. Её можно удалить после выхода. Настройки WebView2 сохранятся в профиле.",
                        "Stop the wallpaper and remove Helios from Startup and the Start menu?\n\nThe application folder will open. You can delete it after Helios exits. Your settings will remain in your Windows profile."),
                Locations.Name,MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
            try
            {
                Links.SetStartup(false);Links.Menu(false);
                Process.Start(new ProcessStartInfo(Locations.AppDir){UseShellExecute=true});
                ExitThread();
            }
            catch(Exception ex){MessageBox.Show(ex.Message,Locations.Name);}
        }

        private static async Task WaitForBrowser(Task task)
        {
            if(await Task.WhenAny(task,Task.Delay(35000))!=task)
            {
                ObserveLater(task);
                throw new TimeoutException(Tr("WebView2 не ответил за 35 секунд.","WebView2 did not respond within 35 seconds."));
            }
            await task;
        }
        private static async void ObserveLater(Task task)
        {
            try {await task;} catch(Exception){/* The caller already handled a startup timeout. */}
        }
        private static async Task<CoreWebView2Environment> OpenBrowser()
        {
            var pending=CoreWebView2Environment.CreateAsync(null,Locations.Profile);
            await WaitForBrowser(pending);
            return await pending;
        }
        private async Task Connect(WebSurface surface)
        {
            var view=surface.View;
            string entry=Origin+(surface.IsPanel?"controls.html":"index.html")+"?lang="+UiLanguage.Code;
            await WaitForBrowser(view.EnsureCoreWebView2Async(environment));
            if(ending||surface.IsDisposed||view.IsDisposed)return;
            CoreWebView2 web=view.CoreWebView2;
            web.SetVirtualHostNameToFolderMapping(Domain,Locations.Site,CoreWebView2HostResourceAccessKind.Deny);
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            web.Settings.AreDefaultScriptDialogsEnabled=false;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.IsZoomControlEnabled=false;
            web.Settings.IsWebMessageEnabled=true;
            web.Settings.AreHostObjectsAllowed=false;
            web.NewWindowRequested+=(s,e)=>e.Handled=true;
            web.DownloadStarting+=(s,e)=>e.Cancel=true;
            web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            web.NavigationStarting+=(s,e)=>{if(e.Uri!=entry)e.Cancel=true;};
            web.NavigationCompleted+=(s,e)=>{
                if(!e.IsSuccess)Later(()=>Lost(surface,Tr("Страница обоев не открылась. ","The wallpaper page failed to load. ")+e.WebErrorStatus));
            };
            web.ProcessFailed+=(s,e)=>{
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                   e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Later(()=>Lost(surface,Tr("Процесс WebView2 завершился.","The WebView2 process stopped.")));
            };
            web.WebMessageReceived+=(s,e)=>{
                if(e.Source!=entry || ending)return;
                string raw=e.WebMessageAsJson;
                if(raw==null||raw.Length>4096)return;
                Receive(surface,raw);
            };
            web.Navigate(entry);
        }
        private void Lost(WebSurface value,string message)
        {
            if(value==panel){ClosePanel();Notify(message);}
            else if(value==wallpaper)Retry(message);
        }
        private void Send(WebSurface target,string data)
        {
            if(ending || target==null || target.IsDisposed || target.View.IsDisposed)return;
            try {target.View.CoreWebView2?.PostWebMessageAsJson(data);}
            catch(Exception){Later(()=>Lost(target,Tr("Не удалось связаться с WebView2.","Could not communicate with WebView2.")));}
        }
        private void Receive(WebSurface surface,string raw)
        {
            Dictionary<string,object> packet;
            try {packet=json.Deserialize<Dictionary<string,object>>(raw);}
            catch(Exception){return;}
            if(packet==null || !packet.ContainsKey("type"))return;
            string command=packet["type"] as string;
            if(surface==wallpaper)
            {
                if(command=="ready")Later(()=>{
                    if(ending||surface!=wallpaper)return;
                    ready=true;failures=0;problem="";playing=null;
                    UpdatePlayback(); ApplyRequestedLanguage(); Installed();
                    if(openWhenReady){openWhenReady=false;OpenPanel();}
                });
                if(command=="state")
                {
                    object language;
                    if(packet.TryGetValue("lang",out language))SetLanguage(language as string);
                    if(panelReady)Send(panel,raw);
                }
                if(command=="error")Later(()=>Lost(surface,packet.ContainsKey("message")?Convert.ToString(packet["message"]):Tr("Ошибка отрисовки.","Rendering failed.")));
            }
            else if(surface==panel)
            {
                switch(command)
                {
                    case "panel":panelReady=true; Send(wallpaper,"{\"type\":\"query\"}");break;
                    case "edit":if(panelReady)Send(wallpaper,raw);break;
                    case "close":Later(()=>{if(panel==surface)ClosePanel();});break;
                    case "side":Later(()=>{if(panel==surface){left=!left;panel.PlacePanel(left);}});break;
                }
            }
        }

        private void ClosePanel()
        {
            var old=panel;panel=null;panelReady=false;
            if(old!=null&&!old.IsDisposed)old.Dispose();
        }
        private async void OpenPanel()
        {
            if(ending)return;
            if(!ready)
            {
                openWhenReady=true;
                if(failures>=6)Restart();
                else Notify(Tr("Идёт запуск обоев. Настройки откроются после загрузки.","Starting the wallpaper. Settings will open when it is ready."));
                return;
            }
            if(panel!=null && !panel.IsDisposed)
            {
                if(!panel.Visible || panel.WindowState==FormWindowState.Minimized)ClosePanel();
                else {panel.Activate();return;}
            }
            // Every control change must be visible, including when opening from manual pause.
            if(paused){paused=false;UpdatePauseLabel();UpdatePlayback();}
            gear.Hide();left=false;
            var form=new WebSurface(true);
            panel=form;
            form.Deactivate+=(s,e)=>Later(()=>{if(panel==form&&!form.ContainsFocus&&Form.ActiveForm!=form)ClosePanel();});
            form.FormClosed+=(s,e)=>{if(panel==form){panel=null;panelReady=false;}};
            try
            {
                form.Show();form.Activate();
                await Connect(form);
            }
            catch(Exception ex){if(panel==form)Lost(form,ex.Message);}
        }
        private void UpdatePlayback()
        {
            if(!ready || ending)return;
            bool play=!(paused||locked||sleeping||DesktopLayer.FullscreenApp());
            if(playing!=play)
            {
                Send(wallpaper,play?"{\"type\":\"pause\",\"value\":false}":"{\"type\":\"pause\",\"value\":true}");
                playing=play;
                UpdateTrayLabel();
            }
        }
        private void ReleaseWallpaper()
        {
            ClosePanel();gear.Hide();ready=false;playing=null;
            var prev=wallpaper;wallpaper=null;
            if(prev!=null && !prev.IsDisposed)prev.Dispose();
        }
        private void Restart()
        {
            if(busy || ending)return;
            ReleaseWallpaper();failures=0;retryAt=0;problem="";
        }
        private void Retry(string message)
        {
            if(ending)return;
            ReleaseWallpaper();
            problem=message;
            retryAt=uptime.ElapsedMilliseconds+Math.Min(5500,900*(++failures));
            if(failures>=6)
            {
                UpdateTrayLabel();
                MessageBox.Show(Tr("Не удалось запустить живые обои.\n\n","The live wallpaper could not start.\n\n")+problem+
                  Tr("\n\nОткройте меню Гелиоса у часов и выберите «Перезапустить обои». Если ошибка повторится, используйте пакет для Lively.",
                        "\n\nRight-click the Helios icon next to the clock and select “Restart wallpaper”. If the issue persists, try the Lively Wallpaper package."),
                  Locations.Name,MessageBoxButtons.OK,MessageBoxIcon.Warning);
            }
        }
        private async void Check(object sender,EventArgs e)
        {
            if(ending||busy)return;
            busy=true;
            try
            {
                long now=uptime.ElapsedMilliseconds;
                bool requested=false;
                if(auto.WaitOne(0)){requested=true;install=true;}
                if(manual.WaitOne(0)){requested=true;install=false;}
                if(options.WaitOne(0)){requested=true;openWhenReady=true;}
                if(requested)queuedLanguage=ReadPreference();
                ApplyRequestedLanguage();
                if(ready && install.HasValue)Installed();
                if(failures>=6 && requested)
                {
                    // A new launch request permits a fresh attempt.
                    failures=0; retryAt=0;
                }
                if(locked||sleeping)return;
                if(wallpaper!=null)
                {
                    if(now>=nextCheck)
                    {
                        nextCheck=now+1500;
                        if(wallpaper.IsDisposed || !wallpaper.IsHandleCreated || !DesktopLayer.IsAttached(wallpaper.Handle))
                        {
                            Retry(Tr("Проводник Windows изменил слой рабочего стола.","File Explorer changed the desktop layer."));return;
                        }
                    }
                    if(!ready && now-startedAt>45000){Retry(Tr("Нет ответа от страницы обоев.","The wallpaper page is not responding."));return;}
                }
                if(wallpaper==null && now>=retryAt && failures<6)
                {
                    if(!DesktopLayer.IsExplorerReady())
                    {
                        if(now>40000)Retry(Tr("Проводник Windows ещё не готов.","File Explorer is not ready yet."));
                        return;
                    }
                    if(environment==null)
                    {
                        environment=await OpenBrowser();
                        if(ending)return;
                    }
                    startedAt=uptime.ElapsedMilliseconds;
                    var form=new WebSurface(false);
                    wallpaper=form;
                    string error;
                    if(!DesktopLayer.Attach(form.Handle,out error,UiLanguage.Code=="en")){Retry(error);return;}
                    form.Show();
                    if(!DesktopLayer.IsAttached(form.Handle)){Retry(Tr("Windows изменила порядок слоёв рабочего стола.","Windows changed the desktop layer order."));return;}
                    await Connect(form);
                    return;
                }
                if(!ready)return;
                if(panel!=null && (panel.IsDisposed || !panel.Visible || panel.WindowState==FormWindowState.Minimized))ClosePanel();
                if(openWhenReady){openWhenReady=false;OpenPanel();}
                UpdatePlayback();
                gear.UpdateVisibility(panel==null && !menu.Visible && DesktopLayer.DesktopActive());
            }
            catch(Exception ex){if(!ending)Retry(ex.Message);}
            finally{busy=false;}
        }

        protected override void ExitThreadCore()
        {
            if(ending)return;
            ending=true; tick.Stop();
            SystemEvents.SessionSwitch-=Session;
            SystemEvents.PowerModeChanged-=Power;
            SystemEvents.DisplaySettingsChanged-=DisplayChanged;
            SystemEvents.SessionEnding-=Shutdown;
            tray.Visible=false;
            ReleaseWallpaper();gear.Dispose();tray.Dispose();menu.Dispose();
            if(icon!=null)icon.Dispose();
            dispatch.Dispose();tick.Dispose();
            options.Dispose();auto.Dispose();manual.Dispose();
            base.ExitThreadCore();
        }
    }
}
