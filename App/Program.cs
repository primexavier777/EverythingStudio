using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.IO.Compression;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.WinForms;

namespace GameStudioPano;

class BorderlessForm : Form
{
    private const int WM_GETMINMAXINFO = 0x0024;
    private const int MONITOR_DEFAULTTONEAREST = 0x00000002;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MINMAXINFO
    {
        public POINT ptReserved;
        public POINT ptMaxSize;
        public POINT ptMaxPosition;
        public POINT ptMinTrackSize;
        public POINT ptMaxTrackSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public int dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hwnd, int dwFlags);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    public BorderlessForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = true;
    }
    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.Style |= 0x00020000 | 0x00080000; // WS_MINIMIZEBOX | WS_SYSMENU
            cp.ExStyle |= 0x00040000; // WS_EX_APPWINDOW (Task Manager Apps + Alt+Tab)
            cp.ExStyle &= ~0x00000080; // clear WS_EX_TOOLWINDOW
            return cp;
        }
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_GETMINMAXINFO)
        {
            var mmi = Marshal.PtrToStructure<MINMAXINFO>(m.LParam);
            var hMon = MonitorFromWindow(Handle, MONITOR_DEFAULTTONEAREST);
            if (hMon != IntPtr.Zero)
            {
                var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                if (GetMonitorInfo(hMon, ref mi))
                {
                    mmi.ptMaxPosition.X = 0;
                    mmi.ptMaxPosition.Y = 0;
                    mmi.ptMaxSize.X = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    mmi.ptMaxSize.Y = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    mmi.ptMaxTrackSize.X = mmi.ptMaxSize.X;
                    mmi.ptMaxTrackSize.Y = mmi.ptMaxSize.Y;
                    Marshal.StructureToPtr(mmi, m.LParam, true);
                    m.Result = IntPtr.Zero;
                    return;
                }
            }
        }
        base.WndProc(ref m);
    }
}

class DockOverlayForm : Form
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref uint attrValue, int attrSize);

    private WebView2? _web;
    private readonly System.Windows.Forms.Timer _animTimer = new() { Interval = 15 };
    private readonly Stopwatch _animWatch = new();
    private int _startW = 12, _startH = 84, _targetW = 12, _targetH = 84;
    private const int FullW = 364, FullH = 472, MinW = 12, MinH = 84, AnimMs = 260;

    public DockOverlayForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(8, 12, 18);
        _animTimer.Tick += OnAnimTick;
    }
    public void AttachWebView(WebView2 web)
    {
        _web = web;
        _web.Dock = DockStyle.None;
        _web.Size = new Size(FullW, FullH);
        _web.Location = new Point(0, (Height - FullH) / 2);
    }
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyDwmBorderColor(BackColor);
    }
    private void ApplyDwmBorderColor(Color c)
    {
        if (!IsHandleCreated) return;
        try
        {
            uint noRound = 1; // DWMWCP_DONOTROUND
            DwmSetWindowAttribute(Handle, 33, ref noRound, sizeof(uint));
            uint bgr = (uint)ColorTranslator.ToWin32(c);
            DwmSetWindowAttribute(Handle, 34, ref bgr, sizeof(uint));
        }
        catch { }
    }
    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x00000080 | 0x00000008; // WS_EX_TOOLWINDOW | WS_EX_TOPMOST
            return cp;
        }
    }
    public void ApplyThemeColor(Color c)
    {
        BackColor = c;
        ApplyDwmBorderColor(c);
        Invalidate();
    }
    private void ApplyBoundsImmediate(int w, int h)
    {
        var wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1920, 1040);
        SetBounds(wa.Right - w, wa.Top + (wa.Height - FullH) / 2, w, FullH);
        if (_web != null) _web.Location = new Point(0, 0);

        using var gp = new System.Drawing.Drawing2D.GraphicsPath();
        int py = (FullH - MinH) / 2, ph = MinH, pr = 6;
        // Mavi cikinti (x: 0..14, ortali 84px) - ustu ve alti tamamen bos/seffaf
        gp.AddArc(0, py, pr * 2, pr * 2, 180, 90);
        gp.AddLine(pr, py, 14, py);
        gp.AddLine(14, py, 14, py + ph);
        gp.AddLine(14, py + ph, pr, py + ph);
        gp.AddArc(0, py + ph - pr * 2, pr * 2, pr * 2, 90, 90);
        gp.CloseFigure();

        // Sohbet kutusu (x: 12..w, tam boy 472px) - cikintinin sagindan dogrudan cikar
        if (w > 16)
        {
            int cx = 12, cw = w - cx, cr = Math.Min(18, cw / 2);
            gp.AddArc(cx, 0, cr * 2, cr * 2, 180, 90);
            gp.AddLine(cx + cr, 0, w, 0);
            gp.AddLine(w, 0, w, FullH);
            gp.AddLine(w, FullH, cx + cr, FullH);
            gp.AddArc(cx, FullH - cr * 2, cr * 2, cr * 2, 90, 90);
            gp.CloseFigure();
        }
        Region = new Region(gp);
    }
    private void OnAnimTick(object? sender, EventArgs e)
    {
        double t = Math.Min(1.0, _animWatch.Elapsed.TotalMilliseconds / AnimMs);
        double ease = 1.0 - Math.Pow(1.0 - t, 3.0);
        int cw = (int)Math.Round(_startW + (_targetW - _startW) * ease);
        ApplyBoundsImmediate(cw, FullH);
        if (t >= 1.0)
        {
            _animTimer.Stop();
        }
    }
    public void SetDockBounds(string mode, bool animate = true)
    {
        int tw = mode == "expand" ? FullW : MinW;
        if (!animate || !IsHandleCreated)
        {
            _animTimer.Stop();
            ApplyBoundsImmediate(tw, FullH);
            return;
        }
        if (_targetW == tw && _animTimer.Enabled) return;
        _startW = Width;
        _startH = FullH;
        _targetW = tw;
        _targetH = FullH;
        _animWatch.Restart();
        _animTimer.Start();
    }
}

static class Program
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

    private static Process? _serverProc;
    private static Process? _freeLlmProc;
    private static bool _allowExit = false;

    // Dashboard klasoru (server.py / server.ps1 oldugu klasor) - exe'den yukari dogru aranir
    private static string DashboardDir
    {
        get
        {
            string dir = AppContext.BaseDirectory.TrimEnd('\\', '/');
            for (int i = 0; i < 6; i++)
            {
                if (File.Exists(Path.Combine(dir, "server.py")) || File.Exists(Path.Combine(dir, "server.ps1")))
                    return dir;
                var coreDir = Path.Combine(dir, "core");
                if (File.Exists(Path.Combine(coreDir, "server.py")) || File.Exists(Path.Combine(coreDir, "server.ps1")))
                    return coreDir;
                var parent = Directory.GetParent(dir);
                if (parent == null) break;
                dir = parent.FullName;
            }
            return AppContext.BaseDirectory;
        }
    }

    [STAThread]
    static void Main()
    {
        const string exitEventName = "EverythingStudio_GracefulExit_v2";
        try
        {
            if (EventWaitHandle.TryOpenExisting(exitEventName, out var oldEv))
            {
                using (oldEv) oldEv.Set();
                var curPid = Process.GetCurrentProcess().Id;
                for (int i = 0; i < 25; i++)
                {
                    if (!Process.GetProcessesByName("MetaNova").Any(p => p.Id != curPid)) break;
                    Thread.Sleep(80);
                }
                foreach (var oldP in Process.GetProcessesByName("MetaNova"))
                {
                    if (oldP.Id == curPid) continue;
                    try { oldP.Kill(entireProcessTree: true); } catch { }
                }
            }
        }
        catch { }

        using var exitEv = new EventWaitHandle(false, EventResetMode.ManualReset, exitEventName);
        ApplicationConfiguration.Initialize();
        var startupSplash = RunStartupSplash();

        var winStatePath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "GameStudioPano", "window_state.txt");

        void SaveWindowState(Form f)
        {
            try
            {
                if (f == null || f.IsDisposed || f.WindowState == FormWindowState.Minimized) return;
                var scr = Screen.FromControl(f);
                var b = f.WindowState == FormWindowState.Maximized ? f.RestoreBounds : f.Bounds;
                if (b.Width < 200 || b.Height < 200) b = scr.WorkingArea;
                Directory.CreateDirectory(Path.GetDirectoryName(winStatePath)!);
                File.WriteAllText(winStatePath,
                    $"{scr.DeviceName}|{b.X}|{b.Y}|{b.Width}|{b.Height}|{(f.WindowState == FormWindowState.Maximized ? 1 : 0)}");
            }
            catch { }
        }

        void RestoreWindowState(Form f)
        {
            try
            {
                if (!File.Exists(winStatePath)) return;
                var parts = File.ReadAllText(winStatePath).Trim().Split('|');
                if (parts.Length < 6) return;
                var dev = parts[0];
                int x = int.Parse(parts[1]), y = int.Parse(parts[2]), w = int.Parse(parts[3]), h = int.Parse(parts[4]);
                bool isMax = parts[5] == "1";
                var targetScr = Screen.AllScreens.FirstOrDefault(s => string.Equals(s.DeviceName, dev, StringComparison.OrdinalIgnoreCase))
                    ?? Screen.AllScreens.FirstOrDefault(s => s.Bounds.Contains(x + Math.Max(1, w) / 2, y + Math.Max(1, h) / 2));
                if (targetScr == null) return;
                f.StartPosition = FormStartPosition.Manual;
                if (isMax)
                {
                    f.Location = new Point(targetScr.Bounds.Left + 40, targetScr.Bounds.Top + 40);
                    f.Size = new Size(Math.Min(1480, targetScr.WorkingArea.Width), Math.Min(900, targetScr.WorkingArea.Height));
                    f.WindowState = FormWindowState.Maximized;
                }
                else
                {
                    f.Bounds = new Rectangle(x, y, Math.Max(640, w), Math.Max(480, h));
                    f.WindowState = FormWindowState.Normal;
                }
            }
            catch { }
        }

        var form = new BorderlessForm
        {
            Text = "MetaNova",
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
            Width = 1480,
            Height = 900,
            WindowState = FormWindowState.Maximized,
            StartPosition = FormStartPosition.CenterScreen,
            BackColor = Color.FromArgb(5, 7, 18),
            Opacity = 0
        };
        RestoreWindowState(form);
        form.Move += (_, _) => { if (form.Visible && form.Opacity > 0.5) SaveWindowState(form); };
        form.ResizeEnd += (_, _) => { if (form.Visible && form.Opacity > 0.5) SaveWindowState(form); };

        bool mainRevealed = false;
        var splashAnimTimer = new System.Windows.Forms.Timer { Interval = 55 };
        int splashWaitTicks = 0;
        void RevealMainWindow()
        {
            if (mainRevealed) return;
            mainRevealed = true;
            try { splashAnimTimer.Stop(); splashAnimTimer.Dispose(); } catch { }
            if (startupSplash != null && !startupSplash.IsDisposed)
            {
                startupSplash.StatusText = "Hazır!";
                startupSplash.ProgressPct = 100;
                startupSplash.Invalidate();
                startupSplash.Update();
                Application.DoEvents();
            }
            form.Opacity = 1;
            form.Activate();
            try
            {
                if (startupSplash != null && !startupSplash.IsDisposed)
                {
                    startupSplash.Close();
                    startupSplash.Dispose();
                }
            }
            catch { }
        }
        splashAnimTimer.Tick += (_, _) =>
        {
            splashWaitTicks++;
            if (startupSplash != null && !startupSplash.IsDisposed)
            {
                startupSplash.OrbitAngle = (startupSplash.OrbitAngle + 10f) % 360f;
                if (startupSplash.ProgressPct < 96)
                    startupSplash.ProgressPct = Math.Min(96, 82 + (splashWaitTicks / 4));
                startupSplash.StatusText = "Arayüz, bellek ve menüler yükleniyor...";
                startupSplash.Invalidate();
            }
            if (splashWaitTicks >= 165) // ~9s safety fallback
                RevealMainWindow();
        };
        splashAnimTimer.Start();

        int dark = 1;
        DwmSetWindowAttribute(form.Handle, 20, ref dark, sizeof(int));

        var trayMenu = new ContextMenuStrip();
        trayMenu.Items.Add("MetaNova'yı AÃ§", null, (_, _) =>
        {
            form.Show();
            if (form.WindowState == FormWindowState.Minimized) form.WindowState = FormWindowState.Maximized;
            form.Activate();
        });
        trayMenu.Items.Add("Ã‡Ä±kÄ±ÅŸ (Tamamen Kapat)", null, (_, _) =>
        {
            _allowExit = true;
            form.Close();
        });

        var trayIcon = new NotifyIcon
        {
            Text = "MetaNova",
            Icon = form.Icon ?? SystemIcons.Application,
            ContextMenuStrip = trayMenu,
            Visible = true
        };
        trayIcon.MouseClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
            {
                if (!form.Visible) form.Show();
                if (form.WindowState == FormWindowState.Minimized) form.WindowState = FormWindowState.Maximized;
                form.Activate();
            }
        };

        var appBg = Color.FromArgb(10, 8, 7); // #0A0807 Warm Obsidian
        var web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = appBg };
        form.Controls.Add(web);

        const string OfflineHtml = """
        <!DOCTYPE html>
        <html lang="tr">
        <head>
          <meta charset="UTF-8" />
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              font-family: 'Segoe UI', system-ui, sans-serif;
              background: #0A0807;
              color: #F5F2ED;
              height: 100vh;
              display: flex;
              align-items: center;
              justify-content: center;
              user-select: none;
              overflow: hidden;
            }
            .box {
              text-align: center;
              max-width: 420px;
              padding: 36px 32px;
              border-radius: 16px;
              background: linear-gradient(180deg, rgba(27,23,20,0.92), rgba(18,15,13,0.96));
              border: 1px solid rgba(255,244,229,0.08);
              border-top-color: rgba(255,244,229,0.15);
              box-shadow: 0 20px 60px rgba(0,0,0,0.6);
            }
            .dot {
              width: 12px; height: 12px; border-radius: 50%;
              background: #F59E0B; margin: 0 auto 18px;
              box-shadow: 0 0 18px rgba(245,158,11,0.55);
              animation: pulse 1.6s infinite;
            }
            @keyframes pulse { 0%,100% { transform: scale(0.92); opacity: 0.7; } 50% { transform: scale(1.18); opacity: 1; } }
            h1 { font-size: 18px; font-weight: 700; margin-bottom: 10px; letter-spacing: 0.3px; }
            p { font-size: 13px; color: #A89F95; line-height: 1.55; margin-bottom: 22px; }
            button {
              background: linear-gradient(135deg, #F59E0B, #D97706);
              color: #140E07; border: 0; border-radius: 10px;
              padding: 10px 22px; font-size: 13px; font-weight: 700;
              cursor: pointer; box-shadow: 0 4px 16px rgba(245,158,11,0.28);
            }
            button:hover { filter: brightness(1.08); }
            .hint { margin-top: 16px; font-size: 11px; color: #8E8A84; font-family: Consolas, monospace; }
          </style>
        </head>
        <body>
          <div class="box">
            <div class="dot"></div>
            <h1>MetaNova Başlatılıyor</h1>
            <p>Yerel servis henüz yanıt vermiyor. Arka plan servisi otomatik olarak yeniden başlatılıyor...</p>
            <button onclick="window.chrome.webview.postMessage('app:retry')">Yeniden Dene</button>
            <div class="hint">Bağlantı sağlandığında otomatik açılır</div>
          </div>
        </body>
        </html>
        """;

        static void HardenWebView(Microsoft.Web.WebView2.Core.CoreWebView2 core)
        {
            var s = core.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.AreBrowserAcceleratorKeysEnabled = false;
            s.IsBuiltInErrorPageEnabled = false;
            s.IsGeneralAutofillEnabled = false;
            s.IsPasswordAutosaveEnabled = false;
            s.AreDevToolsEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            s.IsSwipeNavigationEnabled = false;
            s.IsPinchZoomEnabled = false;
        }

        const string BlockReloadJs = """
            window.addEventListener('keydown', function(e) {
              const k = (e.key || '').toLowerCase();
              if (k === 'f5' || k === 'f12' || ((e.ctrlKey || e.metaKey) && (k === 'r' || k === 'p' || k === 's' || k === 'u' || (e.shiftKey && k === 'i')))) {
                e.preventDefault();
                e.stopPropagation();
                return false;
              }
            }, true);
        """;

        var dockForm = new DockOverlayForm();
        dockForm.SetDockBounds("normal", false);
        var dockWeb = new WebView2 { DefaultBackgroundColor = appBg };
        dockForm.Controls.Add(dockWeb);
        dockForm.AttachWebView(dockWeb);
        dockForm.Load += async (_, _) =>
        {
            try
            {
                var userData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "GameStudioPano", "WebView2");
                var opts = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions(
                    "--renderer-process-limit=1 --disable-background-networking --disable-component-update --disable-extensions --js-flags=--max-old-space-size=128");
                var env = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, userData, opts);
                await dockWeb.EnsureCoreWebView2Async(env);
                HardenWebView(dockWeb.CoreWebView2);
                await dockWeb.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(BlockReloadJs);
                dockWeb.CoreWebView2.WebMessageReceived += (_, e) =>
                {
                    var m = e.TryGetWebMessageAsString();
                    if (m == "dock:expand") dockForm.SetDockBounds("expand");
                    else if (m == "dock:collapse") dockForm.SetDockBounds("normal");
                    else if (m == "dock:tuck") dockForm.SetDockBounds("tuck");
                    else if (m == "dock:untuck") dockForm.SetDockBounds("normal");
                    else if (m == "app:retry")
                    {
                        EnsureServerRunning();
                        try { dockWeb.Source = new Uri("http://127.0.0.1:4173/?dock=1"); } catch { }
                    }
                    else if (m.StartsWith("dock:bg:#"))
                    {
                        try
                        {
                            var c = ColorTranslator.FromHtml(m.Substring("dock:bg:".Length));
                            dockForm.ApplyThemeColor(c);
                            dockWeb.DefaultBackgroundColor = c;
                        }
                        catch { }
                    }
                    else if (m == "dock:showmain")
                    {
                        if (!form.Visible) form.Show();
                        if (form.WindowState == FormWindowState.Minimized) form.WindowState = FormWindowState.Maximized;
                        form.Activate();
                    }
                };
                dockWeb.NavigationStarting += (_, _) => { if (!IsPortOpen(4173)) EnsureServerRunning(); };
                dockWeb.NavigationCompleted += async (_, e) =>
                {
                    if (e.IsSuccess) return;
                    if (e.WebErrorStatus == Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled) return;
                    dockWeb.CoreWebView2.NavigateToString(OfflineHtml);
                    await Task.Delay(1200);
                    EnsureServerRunning();
                    if (IsPortOpen(4173))
                    {
                        try { dockWeb.Source = new Uri("http://127.0.0.1:4173/?dock=1"); } catch { }
                    }
                };
                dockWeb.Source = new Uri("http://127.0.0.1:4173/?dock=1");
            }
            catch { }
        };
        dockForm.Show();

        form.Load += async (_, _) =>
        {
            var userData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "GameStudioPano", "WebView2");
            var opts = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions(
                "--renderer-process-limit=1 --disable-background-networking --disable-component-update --disable-extensions --js-flags=--max-old-space-size=128");
            var env = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, userData, opts);
            await web.EnsureCoreWebView2Async(env);
            HardenWebView(web.CoreWebView2);
            web.CoreWebView2.Settings.IsNonClientRegionSupportEnabled = true;
            await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(BlockReloadJs);
            form.Resize += (_, _) =>
            {
                try
                {
                    if (web.CoreWebView2 != null)
                    {
                        web.CoreWebView2.MemoryUsageTargetLevel =
                            form.WindowState == FormWindowState.Minimized
                                ? Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel.Low
                                : Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel.Normal;
                    }
                }
                catch { }
            };
            web.CoreWebView2.WebMessageReceived += (_, e) =>
            {
                var msg = e.TryGetWebMessageAsString();
                if (msg == "app:ready") { RevealMainWindow(); return; }
                if (msg == "win:min") form.WindowState = FormWindowState.Minimized;
                else if (msg == "win:max")
                    form.WindowState = form.WindowState == FormWindowState.Maximized
                        ? FormWindowState.Normal
                        : FormWindowState.Maximized;
                else if (msg == "win:close")
                {
                    SaveWindowState(form);
                    form.Hide();
                    try { if (web.CoreWebView2 != null) web.CoreWebView2.MemoryUsageTargetLevel = Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel.Low; } catch { }
                }
                else if (msg != null && msg.StartsWith("win:delta:"))
                {
                    var parts = msg.Substring(10).Split(',');
                    if (parts.Length == 2 && int.TryParse(parts[0], out int dx) && int.TryParse(parts[1], out int dy))
                    {
                        if (form.WindowState == FormWindowState.Maximized)
                            form.WindowState = FormWindowState.Normal;
                        form.Left += dx;
                        form.Top += dy;
                    }
                }
                else if (msg == "app:retry")
                {
                    EnsureServerRunning();
                    try { web.Source = new Uri("http://127.0.0.1:4173/"); } catch { }
                }
                else if (msg == "win:drag")
                {
                    ReleaseCapture();
                    SendMessage(form.Handle, 0x00A1, 2, 0);
                }
            };
            web.CoreWebView2.NewWindowRequested += (_, e) =>
            {
                if (!string.IsNullOrWhiteSpace(e.Uri) && !e.Uri.StartsWith("http://127.0.0.1:4173"))
                {
                    e.Handled = true;
                    Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
                }
            };
            web.NavigationStarting += (_, _) =>
            {
                if (!IsPortOpen(4173)) EnsureServerRunning();
            };
            int navRetries = 0;
            bool showingOffline = false;
            web.NavigationCompleted += async (_, e) =>
            {
                if (e.IsSuccess)
                {
                    if (!showingOffline) navRetries = 0;
                    return;
                }
                if (e.WebErrorStatus == Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled) return;
                if (!showingOffline)
                {
                    showingOffline = true;
                    try { web.CoreWebView2.NavigateToString(OfflineHtml); } catch { }
                }
                if (navRetries < 12)
                {
                    navRetries++;
                    EnsureServerRunning();
                    await Task.Delay(1000);
                    if (IsPortOpen(4173))
                    {
                        showingOffline = false;
                        navRetries = 0;
                        try { web.Source = new Uri("http://127.0.0.1:4173/"); } catch { }
                    }
                }
            };
            web.Source = new Uri("http://127.0.0.1:4173/");
        };

        form.FormClosing += (_, e) =>
        {
            SaveWindowState(form);
            if (!_allowExit && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                form.Hide();
                try { if (web.CoreWebView2 != null) web.CoreWebView2.MemoryUsageTargetLevel = Microsoft.Web.WebView2.Core.CoreWebView2MemoryUsageTargetLevel.Low; } catch { }
            }
        };

        form.FormClosed += (_, _) =>
        {
            try { dockForm.Close(); } catch { }
            try { trayIcon.Visible = false; trayIcon.Dispose(); } catch { }
            try
            {
                if (_serverProc is { HasExited: false })
                    _serverProc.Kill(entireProcessTree: true);
            }
            catch { }
        };

        Application.ApplicationExit += (_, _) =>
        {
            try { trayIcon.Visible = false; trayIcon.Dispose(); } catch { }
        };

        var exitThread = new Thread(() =>
        {
            try
            {
                if (exitEv.WaitOne())
                {
                    _allowExit = true;
                    if (form.IsHandleCreated && !form.IsDisposed)
                    {
                        using var doneEv = new ManualResetEventSlim(false);
                        try
                        {
                            form.BeginInvoke(new Action(() =>
                            {
                                try { trayIcon.Visible = false; trayIcon.Dispose(); } catch { }
                                try { dockForm.Close(); } catch { }
                                try { form.Close(); } catch { }
                                try { Application.Exit(); } catch { }
                                doneEv.Set();
                            }));
                            doneEv.Wait(2000);
                        }
                        catch { }
                    }
                    else
                    {
                        try { trayIcon.Visible = false; trayIcon.Dispose(); } catch { }
                    }
                    Environment.Exit(0);
                }
            }
            catch { Environment.Exit(0); }
        }) { IsBackground = true };
        exitThread.Start();

        Application.Run(form);
    }

    private static bool IsFreeLlmOpen() => IsPortOpen(3001) || IsPortOpen(31415);

    private static void StartFreeLlmBackground()
    {
        if (IsFreeLlmOpen()) return;
        try
        {
            var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            var scratchDir = Path.Combine(userProfile, ".gemini", "antigravity", "scratch", "freellmapi");
            var pkgJson = Path.Combine(scratchDir, "package.json");
            var desktopExe = Path.Combine(localApp, "Programs", "freellmapi-desktop", "FreeLLMAPI.exe");
            var desktopBat = Path.Combine(userProfile, "Desktop", "FreeLLMAPI-Baslat.bat");

            if (File.Exists(pkgJson))
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c npm.cmd run dev",
                    WorkingDirectory = scratchDir,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    UseShellExecute = false
                };
                psi.EnvironmentVariables["NODE_OPTIONS"] = "--use-system-ca";
                _freeLlmProc = Process.Start(psi);
            }
            else if (File.Exists(desktopExe))
            {
                _freeLlmProc = Process.Start(new ProcessStartInfo
                {
                    FileName = desktopExe,
                    WorkingDirectory = Path.GetDirectoryName(desktopExe)!,
                    UseShellExecute = false
                });
            }
            else if (File.Exists(desktopBat))
            {
                _freeLlmProc = Process.Start(new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = $"/c \"{desktopBat}\"",
                    WorkingDirectory = Path.GetDirectoryName(desktopBat)!,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    UseShellExecute = false
                });
            }
        }
        catch { }
    }

    private static bool HasFreeLlmInstall()
    {
        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return File.Exists(Path.Combine(userProfile, ".gemini", "antigravity", "scratch", "freellmapi", "package.json"))
            || File.Exists(Path.Combine(localApp, "Programs", "freellmapi-desktop", "FreeLLMAPI.exe"))
            || File.Exists(Path.Combine(userProfile, "Desktop", "FreeLLMAPI-Baslat.bat"));
    }

    private sealed class SpaceSplashForm : Form
    {
        public string StatusText { get; set; } = "Stüdyo çekirdeği hazırlanıyor...";
        public int ProgressPct { get; set; } = 0;
        public float OrbitAngle { get; set; } = 0f;

        public SpaceSplashForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            Width = 500;
            Height = 204;
            BackColor = Color.FromArgb(6, 10, 22);
            ShowInTaskbar = false;
            TopMost = true;
            DoubleBuffered = true;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
            Region = new Region(BuildRoundedRectPath(0, 0, Width, Height, 22f));
        }

        private static GraphicsPath BuildRoundedRectPath(float x, float y, float w, float h, float r)
        {
            float d = r * 2f;
            var p = new GraphicsPath();
            p.AddArc(x, y, d, d, 180, 90);
            p.AddArc(x + w - d, y, d, d, 270, 90);
            p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
            p.AddArc(x, y + h - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        private static GraphicsPath BuildPillPath(RectangleF rect)
        {
            float d = rect.Height;
            var p = new GraphicsPath();
            if (rect.Width <= d)
            {
                p.AddEllipse(rect.X, rect.Y, d, d);
                return p;
            }
            p.AddArc(rect.X, rect.Y, d, d, 90, 180);
            p.AddArc(rect.Right - d, rect.Y, d, d, 270, 180);
            p.CloseFigure();
            return p;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            // Deep space vertical gradient
            using (var bgBrush = new LinearGradientBrush(ClientRectangle,
                Color.FromArgb(8, 14, 30), Color.FromArgb(5, 8, 18), 115f))
            {
                g.FillRectangle(bgBrush, ClientRectangle);
            }

            // Soft radial ice-blue nebula glow behind emblem
            using (var glowPath = new GraphicsPath())
            {
                glowPath.AddEllipse(-30, -20, 260, 240);
                using var pgb = new PathGradientBrush(glowPath)
                {
                    CenterColor = Color.FromArgb(46, 56, 189, 248),
                    SurroundColors = new[] { Color.FromArgb(0, 56, 189, 248) }
                };
                g.FillPath(pgb, glowPath);
            }

            // Subtle starfield dots
            Point[] stars = { new(170, 26), new(245, 42), new(340, 22), new(425, 58), new(395, 138), new(460, 112), new(195, 174), new(310, 168) };
            using (var starBrush = new SolidBrush(Color.FromArgb(120, 226, 238, 252)))
            {
                foreach (var s in stars) g.FillEllipse(starBrush, s.X, s.Y, 2f, 2f);
            }

            // Smooth inset frosted ice-glass border (2px inside Region so corners never clip)
            using (var hull = BuildRoundedRectPath(2.0f, 2.0f, Width - 4f, Height - 4f, 20f))
            using (var borderPen = new Pen(Color.FromArgb(195, 148, 163, 255), 2.4f))
            {
                g.DrawPath(borderPen, hull);
            }
            // Top ice-blue accent strip
            using (var accentPen = new Pen(Color.FromArgb(220, 56, 189, 248), 2.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawLine(accentPen, 34, 2.5f, Width - 34, 2.5f);
            }

            // Left animated orbital core + MetaNova emblem
            float cx = 76f, cy = 92f;
            using (var outerRingPen = new Pen(Color.FromArgb(60, 148, 163, 184), 1.2f))
                g.DrawEllipse(outerRingPen, cx - 42, cy - 42, 84, 84);
            using (var arcPen = new Pen(Color.FromArgb(220, 56, 189, 248), 2.4f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                g.DrawArc(arcPen, cx - 42, cy - 42, 84, 84, OrbitAngle, 105f);
            using (var arcPen2 = new Pen(Color.FromArgb(160, 226, 238, 252), 1.6f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                g.DrawArc(arcPen2, cx - 34, cy - 34, 68, 68, -OrbitAngle * 1.4f + 140f, 70f);

            using (var orbPath = new GraphicsPath())
            {
                orbPath.AddEllipse(cx - 24, cy - 24, 48, 48);
                using var orbBrush = new PathGradientBrush(orbPath)
                {
                    CenterPoint = new PointF(cx - 7, cy - 7),
                    CenterColor = Color.FromArgb(255, 125, 211, 252),
                    SurroundColors = new[] { Color.FromArgb(255, 14, 116, 180) }
                };
                g.FillPath(orbBrush, orbPath);
            }
            // MetaNova eyes
            using (var eyeBrush = new SolidBrush(Color.FromArgb(248, 250, 252)))
            {
                using var leftEye = BuildPillPath(new RectangleF(cx - 9, cy - 5, 4.5f, 10f));
                using var rightEye = BuildPillPath(new RectangleF(cx + 4.5f, cy - 5, 4.5f, 10f));
                g.FillPath(eyeBrush, leftEye);
                g.FillPath(eyeBrush, rightEye);
            }

            // Right content: Title, Subtitle, Percentage, Status, Pill Progress Bar
            using var titleFont = new Font("Segoe UI", 16f, FontStyle.Bold);
            using var subFont = new Font("Consolas", 8.5f, FontStyle.Bold);
            using var pctFont = new Font("Consolas", 12f, FontStyle.Bold);
            using var statusFont = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            using var hintFont = new Font("Consolas", 8f, FontStyle.Regular);

            using var whiteBrush = new SolidBrush(Color.FromArgb(248, 250, 252));
            using var skyBrush = new SolidBrush(Color.FromArgb(125, 211, 252));
            using var slateBrush = new SolidBrush(Color.FromArgb(186, 202, 224));
            using var mutedBrush = new SolidBrush(Color.FromArgb(115, 134, 160));

            g.DrawString("METANOVA", titleFont, whiteBrush, 142, 34);
            g.DrawString("SPACE STUDIO ORCHESTRATOR", subFont, skyBrush, 144, 63);

            string pctTxt = $"{ProgressPct}%";
            var pctSize = g.MeasureString(pctTxt, pctFont);
            g.DrawString(pctTxt, pctFont, skyBrush, Width - 30 - pctSize.Width, 38);

            g.DrawString(StatusText, statusFont, slateBrush, new RectangleF(144, 96, Width - 174, 24));

            // Pill Progress Track & Fill
            var trackRect = new RectangleF(144, 128, Width - 174, 8);
            using (var trackPath = BuildPillPath(trackRect))
            using (var trackBrush = new SolidBrush(Color.FromArgb(40, 226, 238, 252)))
            {
                g.FillPath(trackBrush, trackPath);
            }
            float fillW = Math.Max(14f, trackRect.Width * (Math.Clamp(ProgressPct, 0, 100) / 100f));
            var fillRect = new RectangleF(trackRect.X, trackRect.Y, fillW, trackRect.Height);
            using (var fillPath = BuildPillPath(fillRect))
            using (var fillBrush = new LinearGradientBrush(fillRect,
                Color.FromArgb(2, 132, 199), Color.FromArgb(224, 242, 254), 0f))
            {
                g.FillPath(fillBrush, fillPath);
            }

            string hintTxt = "Yerel Motor · P2P Ağ · WebView2";
            var hintSize = g.MeasureString(hintTxt, hintFont);
            g.DrawString(hintTxt, hintFont, mutedBrush, Width - 30 - hintSize.Width, 148);
        }
    }

    private static SpaceSplashForm RunStartupSplash()
    {
        bool needFreeLlm = !IsFreeLlmOpen() && HasFreeLlmInstall();
        bool needStudio = !IsPortOpen(4173);

        var splash = new SpaceSplashForm
        {
            StatusText = needFreeLlm ? "API sunucusu başlatılıyor..." : "Stüdyo çekirdeği hazırlanıyor...",
            ProgressPct = 4
        };
        splash.Show();
        Application.DoEvents();

        void SetProgress(string text, int pct)
        {
            if (splash.IsDisposed) return;
            splash.StatusText = text;
            splash.ProgressPct = Math.Clamp(pct, 0, 100);
            splash.OrbitAngle = (splash.OrbitAngle + 14f) % 360f;
            splash.Invalidate();
            splash.Update();
            Application.DoEvents();
        }

        if (needFreeLlm)
        {
            SetProgress("API anahtarları sunucusu başlatılıyor (FreeLLMAPI)...", 12);
            var startTask = Task.Run(() =>
            {
                StartFreeLlmBackground();
                for (int i = 0; i < 60; i++)
                {
                    if (IsFreeLlmOpen()) return true;
                    Thread.Sleep(250);
                }
                return IsFreeLlmOpen();
            });
            int tick = 0;
            while (!startTask.IsCompleted)
            {
                tick++;
                int pct = Math.Min(58, 12 + (tick / 2));
                SetProgress("API anahtarları sunucusu başlatılıyor (FreeLLMAPI)...", pct);
                Thread.Sleep(60);
            }
            bool up = false;
            try { up = startTask.GetAwaiter().GetResult(); } catch { }
            SetProgress(up ? "API sunucusu hazır. Stüdyo başlatılıyor..." : "API sunucusu zaman aşımına uğradı, devam ediliyor...", 64);
        }
        else
        {
            SetProgress(IsFreeLlmOpen() ? "API sunucusu hazır (FreeLLMAPI)..." : "Stüdyo başlatılıyor...", 45);
            Thread.Sleep(180);
        }

        if (needStudio)
        {
            var studioTask = Task.Run(EnsureServerRunning);
            int sTick = 0;
            while (!studioTask.IsCompleted)
            {
                sTick++;
                SetProgress("MetaNova sunucusu başlatılıyor...", Math.Min(80, 64 + sTick));
                Thread.Sleep(60);
            }
            try { studioTask.GetAwaiter().GetResult(); } catch { }
        }
        else
        {
            SetProgress("MetaNova bağlantısı doğrulandı...", 78);
            Thread.Sleep(140);
        }
        SetProgress("Arayüz, bellek ve menüler yükleniyor...", 82);
        return splash;
    }

    private static bool IsPortOpen(int port)
    {
        try
        {
            using var tcp = new TcpClient();
            var ar = tcp.BeginConnect("127.0.0.1", port, null, null);
            return ar.AsyncWaitHandle.WaitOne(200) && tcp.Connected;
        }
        catch { return false; }
    }

    private static void EnsureBundledPth(string pyDir)
    {
        try
        {
            var pthFile = Path.Combine(pyDir, "python312._pth");
            if (!File.Exists(pthFile)) return;
            var lines = File.ReadAllLines(pthFile).Select(l => l.Trim()).ToList();
            bool changed = false;
            if (!lines.Contains("..")) { lines.Add(".."); changed = true; }
            if (!lines.Contains(DashboardDir, StringComparer.OrdinalIgnoreCase)) { lines.Add(DashboardDir); changed = true; }
            if (changed) File.WriteAllLines(pthFile, lines);
        }
        catch { }
    }

    private static string? ResolvePythonExe()
    {
        var bundledDir = Path.Combine(DashboardDir, ".python");
        var bundled = Path.Combine(bundledDir, "python.exe");
        if (File.Exists(bundled))
        {
            EnsureBundledPth(bundledDir);
            return bundled;
        }

        var candidates = new List<string>();
        foreach (var cmd in new[] { "python", "python3" })
        {
            try
            {
                var p = Process.Start(new ProcessStartInfo
                {
                    FileName = "where.exe",
                    Arguments = cmd,
                    RedirectStandardOutput = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
                if (p != null)
                {
                    var outTxt = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(1500);
                    foreach (var line in outTxt.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        var trimmed = line.Trim();
                        if (!string.IsNullOrEmpty(trimmed) && !trimmed.Contains("WindowsApps", StringComparison.OrdinalIgnoreCase))
                            candidates.Add(trimmed);
                    }
                }
            }
            catch { }
        }
        var localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach (var ver in new[] { "Python313", "Python312", "Python311", "Python310" })
            candidates.Add(Path.Combine(localApp, "Programs", "Python", ver, "python.exe"));

        foreach (var c in candidates.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (!File.Exists(c)) continue;
            try
            {
                using var chk = Process.Start(new ProcessStartInfo
                {
                    FileName = c,
                    Arguments = "--version",
                    UseShellExecute = false,
                    CreateNoWindow = true
                });
                if (chk != null && chk.WaitForExit(1500) && chk.ExitCode == 0)
                    return c;
            }
            catch { }
        }

        // Python bulunamadi: resmi Python 3.12 Embeddable (~10 MB) otomatik indir
        Form? splash = null;
        try
        {
            splash = new Form
            {
                FormBorderStyle = FormBorderStyle.None,
                StartPosition = FormStartPosition.CenterScreen,
                Width = 420,
                Height = 110,
                BackColor = Color.FromArgb(18, 16, 24),
                TopMost = true
            };
            var lbl = new Label
            {
                Dock = DockStyle.Fill,
                ForeColor = Color.FromArgb(245, 240, 255),
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                TextAlign = ContentAlignment.MiddleCenter,
                Text = "MetaNova hazırlanıyor...\nEksik Python bileşeni otomatik indiriliyor (~10 MB)"
            };
            splash.Controls.Add(lbl);
            splash.Show();
            Application.DoEvents();

            var pyDir = Path.Combine(DashboardDir, ".python");
            Directory.CreateDirectory(pyDir);
            var zipPath = Path.Combine(Path.GetTempPath(), "es_python_embed.zip");
            var dlTask = Task.Run(async () =>
            {
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
                var bytes = await http.GetByteArrayAsync("https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip");
                await File.WriteAllBytesAsync(zipPath, bytes);
            });
            while (!dlTask.IsCompleted)
            {
                Application.DoEvents();
                Thread.Sleep(40);
            }
            dlTask.GetAwaiter().GetResult();
            ZipFile.ExtractToDirectory(zipPath, pyDir, overwriteFiles: true);
            try { File.Delete(zipPath); } catch { }
            EnsureBundledPth(pyDir);
            if (File.Exists(bundled)) return bundled;
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"Python bulunamadı ve otomatik indirilemedi:\n{ex.Message}\n\nLütfen python.org üzerinden Python 3.12 kurun.",
                "MetaNova",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
        finally
        {
            try { splash?.Close(); splash?.Dispose(); } catch { }
        }
        return null;
    }

    private static void EnsureServerRunning()
    {
        if (IsPortOpen(4173)) return;
        var serverPy = Path.Combine(DashboardDir, "server.py");
        if (File.Exists(serverPy))
        {
            var pyExe = ResolvePythonExe();
            if (string.IsNullOrEmpty(pyExe)) return;
            _serverProc = Process.Start(new ProcessStartInfo
            {
                FileName = pyExe,
                Arguments = $"-u \"{serverPy}\"",
                WorkingDirectory = DashboardDir,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                UseShellExecute = false,
                RedirectStandardError = true
            });
        }
        else
        {
            var script = Path.Combine(DashboardDir, "server.ps1");
            if (!File.Exists(script))
            {
                MessageBox.Show(
                    "server.py bulunamadı!\n\nMetaNova.exe tek başına çalışmaz; core klasöründeki dosyalarla birlikte çalıştırılmalıdır.",
                    "MetaNova",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }
            _serverProc = Process.Start(new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = $"-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{script}\"",
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                UseShellExecute = false
            });
        }
        for (int i = 0; i < 60; i++)
        {
            if (IsPortOpen(4173)) return;
            if (_serverProc != null && _serverProc.HasExited) break;
            Thread.Sleep(100);
        }
        if (!IsPortOpen(4173) && _serverProc != null && _serverProc.HasExited)
        {
            string err = "";
            try { err = _serverProc.StandardError.ReadToEnd().Trim(); } catch { }
            if (!string.IsNullOrEmpty(err))
            {
                MessageBox.Show(
                    $"Yerel sunucu başlatılamadı (kod {_serverProc.ExitCode}):\n\n{err}",
                    "MetaNova",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
        }
    }
}
