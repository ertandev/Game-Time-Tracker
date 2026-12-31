const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, dialog, powerMonitor, session, net, screen, globalShortcut, clipboard } = require('electron');
const path  = require('path');
const { exec, execFile, spawn } = require('child_process');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const {
  normalizeOverlaySettings,
  computeOverlayBounds,
  shouldShowOverlay,
  sortDisplaysForUI,
  validateOverlayShortcut,
  DEFAULT_OVERLAY_HOTKEY
} = require('./overlay-layout.js');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    if (commandLine.includes('--hidden') || commandLine.includes('--minimized')) {
      return;
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.name = 'GameTime Tracker';
  if (process.platform === 'win32') {
    app.setAppUserModelId(app.isPackaged ? 'com.ertandev.gametimetracker' : process.execPath);
  }

let mainWindow    = null;
let overlayWindow = null;
let tray          = null;
let processPoller = null;
let idleProcess   = null;
let currentLang   = 'tr';
let isManualCheck = false;
let closeToTray   = true;
let autoLaunchOnGameEnabled = false;
let baseTrayIcon  = null;
let trayState     = { status: 'idle', gameName: '', timeText: '' };
let cachedMenuIcons = {};
let lastTrayMenuKey = '';

let overlayConfig = normalizeOverlaySettings({});
let overlayState  = { status: 'idle', pauseReason: null, gameName: '', timeText: '00:00:00', lang: 'tr' };
let overlayContentSize = { width: 220, height: 64 };
let overlayPreviewMode = false;
let overlayPreviewState = null;
let overlayEditMode = false;
let overlayDragOrigin = null;
let lastForegroundProc = '';
let registeredOverlayHotkey = null;
let overlayHotkeySuspended = false;

const MAIN_TRANSLATIONS = {
  tr: { open: 'Aç', exit: 'Çıkış', defaultToolTip: 'GameTime Tracker', running: 'Çalışıyor', paused: 'Duraklatıldı', overlay: 'Oyun İçi Arayüz' },
  en: { open: 'Open', exit: 'Exit', defaultToolTip: 'GameTime Tracker', running: 'Running', paused: 'Paused', overlay: 'In-Game Overlay' }
};

// ─── Window ───────────────────────────────────────────────────────────────────
function createWindow() {
  const iconPath = process.platform === 'win32' && fs.existsSync(path.join(__dirname, 'icon.ico'))
    ? path.join(__dirname, 'icon.ico')
    : path.join(__dirname, 'icon.png');
  const appIcon = nativeImage.createFromPath(iconPath);

  mainWindow = new BrowserWindow({
    width: 1100, height: 720,
    minWidth: 800, minHeight: 560,
    frame: false,
    backgroundColor: '#0d1117',
    icon: appIcon,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false
    },
    show: false
  });
  mainWindow.setIcon(appIcon);
  mainWindow.loadFile('index.html');
  mainWindow.once('ready-to-show', () => {
    const shouldMinimize = process.argv.includes('--hidden') || process.argv.includes('--minimized');
    if (!shouldMinimize) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  mainWindow.on('app-command', (e, cmd) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (cmd === 'browser-backward') {
      mainWindow.webContents.send('nav-command', 'back');
    } else if (cmd === 'browser-forward') {
      mainWindow.webContents.send('nav-command', 'forward');
    }
  });
  mainWindow.on('close', e => {
    if (closeToTray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    destroyOverlayWindow();
    mainWindow = null;
  });
}

// ─── Overlay Window ───────────────────────────────────────────────────────────
function getOverlayBounds() {
  return computeOverlayBounds(
    screen.getPrimaryDisplay(),
    overlayContentSize,
    overlayConfig,
    screen.getAllDisplays()
  );
}

function applyOverlayBounds() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  try {
    const bounds = getOverlayBounds();
    overlayWindow.setBounds(bounds);
  } catch (e) {
    console.warn('Failed to apply overlay bounds:', e.message);
  }
}

function getEffectiveOverlayState() {
  return (overlayPreviewMode && overlayPreviewState) ? overlayPreviewState : overlayState;
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;
  const bounds = getOverlayBounds();
  overlayWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'overlay-preload.js'),
      backgroundThrottling: false
    }
  });

  try {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    overlayWindow.setIgnoreMouseEvents(true);
  } catch (e) {
    console.warn('Failed to configure overlay window flags:', e.message);
  }

  overlayWindow.loadFile('overlay.html');
  overlayWindow.webContents.on('did-finish-load', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    overlayWindow.webContents.send('overlay-config', overlayConfig);
    overlayWindow.webContents.send('overlay-state', getEffectiveOverlayState());
    overlayWindow.webContents.send('overlay-edit-mode', overlayEditMode);
    applyOverlayBounds();
    syncOverlayVisibility();
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  return overlayWindow;
}

function destroyOverlayWindow() {
  overlayEditMode = false;
  overlayPreviewMode = false;
  overlayPreviewState = null;
  overlayDragOrigin = null;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try {
      overlayWindow.destroy();
    } catch (e) {
      console.warn('Failed to destroy overlay window:', e.message);
    }
  }
  overlayWindow = null;
}

function syncOverlayVisibility() {
  const visible = shouldShowOverlay(overlayConfig, overlayState.status, overlayPreviewMode || overlayEditMode);
  if (!visible) {
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      overlayWindow.hide();
    }
    return;
  }

  const win = createOverlayWindow();
  if (!win || win.isDestroyed()) return;
  applyOverlayBounds();
  try {
    win.setIgnoreMouseEvents(!overlayEditMode);
    win.setFocusable(!!overlayEditMode);
  } catch {}
  if (!win.isVisible()) {
    win.showInactive();
  }
  try {
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.moveTop();
  } catch {}
}

function setOverlayEditMode(enabled) {
  overlayEditMode = !!enabled;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try {
      overlayWindow.setIgnoreMouseEvents(!overlayEditMode);
      overlayWindow.setFocusable(overlayEditMode);
    } catch {}
    overlayWindow.webContents.send('overlay-edit-mode', overlayEditMode);
  }
  syncOverlayVisibility();
}

function toggleOverlayFromMain() {
  overlayConfig = normalizeOverlaySettings({ ...overlayConfig, enabled: !overlayConfig.enabled });
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-config', overlayConfig);
  }
  syncOverlayVisibility();
  updateTrayMenu();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay-toggled', overlayConfig.enabled);
  }
}

function acceleratorToWin32Hotkey(accelerator) {
  if (typeof accelerator !== 'string') return null;
  const parts = accelerator.split('+').map(p => p.trim()).filter(Boolean);
  let ctrl = 0, alt = 0, shift = 0, vk = 0;
  const VK_MAP = {
    Space: 32, Tab: 9, Enter: 13, Backspace: 8, Escape: 27,
    PageUp: 33, PageDown: 34, End: 35, Home: 36,
    Left: 37, Up: 38, Right: 39, Down: 40,
    PrintScreen: 44, Insert: 45, Delete: 46, Pause: 19, ScrollLock: 145,
    nummult: 106, numadd: 107, numsub: 109, numdec: 110, numdiv: 111,
    ';': 186, '=': 187, ',': 188, '-': 189, '.': 190, '/': 191,
    '`': 192, '[': 219, '\\': 220, ']': 221, "'": 222
  };
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === 'commandorcontrol' || low === 'ctrl' || low === 'control') ctrl = 1;
    else if (low === 'alt' || low === 'option') alt = 1;
    else if (low === 'shift') shift = 1;
    else if (/^[a-z]$/i.test(p)) vk = p.toUpperCase().charCodeAt(0);
    else if (/^[0-9]$/.test(p)) vk = p.charCodeAt(0);
    else if (/^f([1-9]|1[0-2])$/i.test(p)) vk = 111 + parseInt(p.slice(1), 10);
    else if (/^num([0-9])$/i.test(p)) vk = 96 + parseInt(p.slice(3), 10);
    else if (VK_MAP[p]) vk = VK_MAP[p];
    else if (VK_MAP[low]) vk = VK_MAP[low];
  }
  return vk > 0 ? { ctrl, alt, shift, vk } : null;
}

function sendHotkeyToIdleWatcher() {
  if (!idleProcess || !idleProcess.stdin || idleProcess.killed) return;
  try {
    if (!overlayConfig.hotkeyEnabled || overlayHotkeySuspended) {
      idleProcess.stdin.write('HOTKEY:off\n');
      return;
    }
    const check = validateOverlayShortcut(overlayConfig.hotkey);
    const accel = check.valid ? check.normalized : DEFAULT_OVERLAY_HOTKEY;
    const winKey = acceleratorToWin32Hotkey(accel);
    if (winKey) {
      idleProcess.stdin.write(`HOTKEY:${winKey.ctrl},${winKey.alt},${winKey.shift},${winKey.vk}\n`);
    } else {
      idleProcess.stdin.write('HOTKEY:off\n');
    }
  } catch {}
}

function syncOverlayShortcut() {
  if (registeredOverlayHotkey) {
    try {
      globalShortcut.unregister(registeredOverlayHotkey);
    } catch {}
    registeredOverlayHotkey = null;
  }
  sendHotkeyToIdleWatcher();

  if (!overlayConfig.hotkeyEnabled || overlayHotkeySuspended) {
    return { ok: true, registered: false };
  }

  const check = validateOverlayShortcut(overlayConfig.hotkey);
  const accel = check.valid ? check.normalized : DEFAULT_OVERLAY_HOTKEY;

  // On Windows, WH_KEYBOARD_LL in idleProcess handles global hotkeys reliably even inside games
  if (process.platform === 'win32' && idleProcess && !idleProcess.killed) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay-shortcut-status', { ok: true, accelerator: accel });
    }
    return { ok: true, registered: true, accelerator: accel };
  }

  try {
    const ok = globalShortcut.register(accel, () => {
      toggleOverlayFromMain();
    });
    if (ok) {
      registeredOverlayHotkey = accel;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('overlay-shortcut-status', { ok: true, accelerator: accel });
      }
      return { ok: true, registered: true, accelerator: accel };
    }
    console.warn('Overlay global shortcut could not be registered:', accel);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay-shortcut-status', { ok: false, accelerator: accel, reason: 'in_use' });
    }
    return { ok: false, registered: false, accelerator: accel, reason: 'in_use' };
  } catch (e) {
    console.warn('Failed to register overlay shortcut:', e.message);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay-shortcut-status', { ok: false, accelerator: accel, reason: 'in_use' });
    }
    return { ok: false, registered: false, accelerator: accel, reason: 'in_use' };
  }
}

// ─── Process helpers ──────────────────────────────────────────────────────────
const SYSTEM_PROCS = new Set([
  'system', 'registry', 'smss.exe', 'csrss.exe', 'wininit.exe',
  'winlogon.exe', 'services.exe', 'lsass.exe', 'fontdrvhost.exe',
  'dwm.exe', 'audiodg.exe', 'spoolsv.exe', 'searchindexer.exe',
  'taskhostw.exe', 'sihost.exe', 'ctfmon.exe', 'dllhost.exe',
  'conhost.exe', 'explorer.exe', 'shellexperiencehost.exe',
  'startmenuexperiencehost.exe', 'runtimebroker.exe', 'securityhealthservice.exe',
  'sgrmbroker.exe', 'wsappx.exe', 'wudfhost.exe', 'msdtc.exe',
  'electron.exe', 'node.exe', 'code.exe', 'powershell.exe', 'cmd.exe'
]);

function parseTasklist(stdout) {
  const seen = new Set();
  const list = [];
  for (const line of stdout.split('\n')) {
    const m = line.match(/^"([^"]+)","(\d+)/);
    if (!m) continue;
    const name = m[1];
    const key  = name.toLowerCase();
    if (seen.has(key) || SYSTEM_PROCS.has(key)) continue;
    seen.add(key);
    list.push({ name, pid: parseInt(m[2]) });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

function parsePowerShellList(stdout) {
  const seen = new Set();
  const list = [];
  const lines = stdout.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const m = line.match(/^"([^"]+)","(\d+)",(?:"([^"]*)"|)/);
    if (!m) continue;
    let name = m[1];
    if (!name.toLowerCase().endsWith('.exe')) {
      name += '.exe';
    }
    const key = name.toLowerCase();
    if (seen.has(key) || SYSTEM_PROCS.has(key)) continue;
    seen.add(key);
    list.push({ name, pid: parseInt(m[2]), path: m[3] || '' });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

// ─── Polling (auto detect open/close) ────────────────────────────────────────
let pollerInFlight = false;
let pollerInFlightSince = 0;

function sendProcessListToRenderer(names) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('process-list', names);
  } catch {}
}

function pollProcessesFallback() {
  execFile(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', '(Get-Process).ProcessName | Select-Object -Unique'],
    { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
    (err, stdout) => {
      pollerInFlight = false;
      if (err || !stdout) return;
      const seen = new Set();
      const names = [];
      for (const raw of stdout.split(/\r?\n/)) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const key = (trimmed.toLowerCase().endsWith('.exe') ? trimmed : `${trimmed}.exe`).toLowerCase();
        if (seen.has(key) || SYSTEM_PROCS.has(key)) continue;
        seen.add(key);
        names.push(key);
      }
      sendProcessListToRenderer(names);
    }
  );
}

function pollProcessesNow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (pollerInFlight && (Date.now() - pollerInFlightSince) < 8000) return;
  pollerInFlight = true;
  pollerInFlightSince = Date.now();
  execFile(
    'tasklist',
    ['/fo', 'csv', '/nh'],
    { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
    (err, stdout) => {
      if (err || !stdout) {
        if (err) console.warn('tasklist poll failed, falling back to PowerShell:', err.message);
        pollProcessesFallback();
        return;
      }
      pollerInFlight = false;
      const names = parseTasklist(stdout).map(p => p.name.toLowerCase());
      sendProcessListToRenderer(names);
    }
  );
}

function startPoller() {
  if (processPoller) {
    pollProcessesNow();
    return;
  }
  pollProcessesNow();
  processPoller = setInterval(pollProcessesNow, 3000);
}

function stopPoller() {
  if (processPoller) {
    clearInterval(processPoller);
    processPoller = null;
  }
  pollerInFlight = false;
}

// ─── Foreground Window + Idle Time Poller ───────────────────────────────
// Every second: outputs "foregroundProcessName|idleMs"
// - foregroundProcessName: which EXE has focus right now
// - idleMs: how long since ANY keyboard/mouse input system-wide
const PS_WATCHER = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public class WinHelper {
  [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();
  [DllImport(\"user32.dll\")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport(\"user32.dll\")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport(\"user32.dll\")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  
  [DllImport(\"kernel32.dll\", SetLastError = true)]
  public static extern IntPtr OpenProcess(int dwDesiredAccess, bool bInheritHandle, int dwProcessId);
  
  [DllImport(\"kernel32.dll\", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, System.Text.StringBuilder lpExeName, ref int lpdwSize);
  
  [DllImport(\"kernel32.dll\", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool CloseHandle(IntPtr hObject);

  private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
  [DllImport(\"user32.dll\", SetLastError = true)]
  private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
  [DllImport(\"user32.dll\", SetLastError = true)]
  private static extern bool UnhookWindowsHookEx(IntPtr hhk);
  [DllImport(\"user32.dll\")]
  private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
  [DllImport(\"kernel32.dll\", CharSet = CharSet.Auto)]
  private static extern IntPtr GetModuleHandle(string lpModuleName);
  [DllImport(\"user32.dll\")]
  private static extern short GetAsyncKeyState(int vKey);
  [StructLayout(LayoutKind.Sequential)]
  private struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int ptX; public int ptY; }
  [DllImport(\"user32.dll\")]
  private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);
  [DllImport(\"user32.dll\")]
  private static extern bool TranslateMessage(ref MSG lpMsg);
  [DllImport(\"user32.dll\")]
  private static extern IntPtr DispatchMessage(ref MSG lpMsg);

  private static IntPtr _hookId = IntPtr.Zero;
  private static LowLevelKeyboardProc _proc = HookCallback;
  private static volatile int _targetVk = 0;
  private static volatile bool _needCtrl = false;
  private static volatile bool _needAlt = false;
  private static volatile bool _needShift = false;
  private static int _lastTriggerTick = 0;

  public static void StartHotkeyWatcher() {
    var hookThread = new Thread(() => {
      _hookId = SetWindowsHookEx(13, _proc, GetModuleHandle(null), 0);
      MSG msg;
      while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) {
        TranslateMessage(ref msg);
        DispatchMessage(ref msg);
      }
      if (_hookId != IntPtr.Zero) UnhookWindowsHookEx(_hookId);
    });
    hookThread.IsBackground = true;
    hookThread.Start();

    var stdinThread = new Thread(() => {
      try {
        string line;
        while ((line = Console.ReadLine()) != null) {
          line = line.Trim();
          if (line == \"HOTKEY:off\") {
            _targetVk = 0;
          } else if (line.StartsWith(\"HOTKEY:\")) {
            var parts = line.Substring(7).Split(',');
            if (parts.Length == 4) {
              int vk;
              if (int.TryParse(parts[3], out vk) && vk > 0) {
                _needCtrl = parts[0] == \"1\";
                _needAlt = parts[1] == \"1\";
                _needShift = parts[2] == \"1\";
                _targetVk = vk;
              }
            }
          }
        }
      } catch {}
    });
    stdinThread.IsBackground = true;
    stdinThread.Start();
  }

  private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
    if (nCode >= 0 && _targetVk > 0) {
      int msgType = wParam.ToInt32();
      if (msgType == 0x0100 || msgType == 0x0104) {
        int vkCode = Marshal.ReadInt32(lParam);
        if (vkCode == _targetVk) {
          bool ctrlDown = (GetAsyncKeyState(0x11) & 0x8000) != 0;
          bool altDown = (GetAsyncKeyState(0x12) & 0x8000) != 0;
          bool shiftDown = (GetAsyncKeyState(0x10) & 0x8000) != 0;
          if (ctrlDown == _needCtrl && altDown == _needAlt && shiftDown == _needShift) {
            int now = Environment.TickCount;
            if (unchecked(now - _lastTriggerTick) > 300) {
              _lastTriggerTick = now;
              Console.WriteLine(\"HOTKEY_TRIGGERED\");
            }
          }
        }
      }
    }
    return CallNextHookEx(_hookId, nCode, wParam, lParam);
  }

  public static uint GetIdleMs() {
    var i = new LASTINPUTINFO(); i.cbSize = (uint)System.Runtime.InteropServices.Marshal.SizeOf(i);
    GetLastInputInfo(ref i); return (uint)(Environment.TickCount - i.dwTime);
  }
  
  public static string GetActiveProcessName() {
    IntPtr hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero || IsIconic(hwnd) || !IsWindowVisible(hwnd)) return "";
    int pid = 0;
    GetWindowThreadProcessId(hwnd, out pid);
    if (pid == 0) return "";
    try {
      using (var p = System.Diagnostics.Process.GetProcessById(pid)) {
        return p.ProcessName.ToLowerInvariant();
      }
    } catch {
      // Fallback for elevated processes (PROCESS_QUERY_LIMITED_INFORMATION = 0x1000)
      IntPtr hProcess = OpenProcess(0x1000, false, pid);
      if (hProcess != IntPtr.Zero) {
        try {
          var sb = new System.Text.StringBuilder(1024);
          int size = sb.Capacity;
          if (QueryFullProcessImageName(hProcess, 0, sb, ref size)) {
            string fullPath = sb.ToString();
            string fileName = System.IO.Path.GetFileNameWithoutExtension(fullPath);
            return fileName.ToLowerInvariant();
          }
        } finally {
          CloseHandle(hProcess);
        }
      }
      return "";
    }
  }
}
"@ -ErrorAction SilentlyContinue
[WinHelper]::StartHotkeyWatcher()
while (\$true) {
  \$name = [WinHelper]::GetActiveProcessName()
  \$idle = [WinHelper]::GetIdleMs()
  Write-Output "\$name|\$idle"
  Start-Sleep -Milliseconds 1000
}
`;

function startIdlePoller() {
  if (process.platform !== 'win32') return;

  try {
    idleProcess = spawn('powershell', [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', PS_WATCHER
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    sendHotkeyToIdleWatcher();

    idleProcess.on('error', (err) => {
      console.warn('PowerShell idle watcher error:', err.message);
      idleProcess = null;
    });

    let buf = '';
    idleProcess.stdout.on('data', data => {
      buf += data.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed === 'HOTKEY_TRIGGERED') {
          if (!overlayHotkeySuspended && overlayConfig.hotkeyEnabled) {
            toggleOverlayFromMain();
          }
          continue;
        }
        const sep = trimmed.lastIndexOf('|');
        if (sep < 0) continue;
        const procName = trimmed.slice(0, sep);
        const idleMs   = parseInt(trimmed.slice(sep + 1));
        if (mainWindow && !isNaN(idleMs)) {
          mainWindow.webContents.send('win-status', { procName, idleMs });
        }
        if (procName !== lastForegroundProc) {
          lastForegroundProc = procName;
          if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible() && !overlayEditMode) {
            try {
              overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
              overlayWindow.moveTop();
            } catch {}
          }
        }
      }
    });

    idleProcess.on('exit', () => {
      idleProcess = null;
      if (!app.isQuitting) setTimeout(startIdlePoller, 3000);
    });
  } catch (err) {
    console.warn('Failed to start idle poller:', err.message);
  }
}

// ─── IPC ──────────────────────────────────────────────────────────────────────
ipcMain.handle('get-app-version', () => app.getVersion());

// One-shot scan (invokable)
ipcMain.handle('scan-processes', () =>
  new Promise(resolve => {
    if (process.platform !== 'win32') return resolve([]);
    exec('powershell -NoProfile -NonInteractive -Command "Get-Process | Where-Object MainWindowTitle | Select-Object -Property ProcessName, Id, Path | ConvertTo-Csv -NoTypeInformation"', { windowsHide: true }, (err, stdout) => {
      resolve(err ? [] : parsePowerShellList(stdout));
    });
  })
);

ipcMain.handle('store-read', async (event, key) => {
  try {
    const filePath = path.join(app.getPath('userData'), `${key}.json`);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
  } catch (e) {
    console.error('Failed to read store from disk:', e);
  }
  return null;
});

ipcMain.handle('store-write', async (event, key, data) => {
  try {
    const filePath = path.join(app.getPath('userData'), `${key}.json`);
    fs.writeFileSync(filePath, data, 'utf8');
    return true;
  } catch (e) {
    console.error('Failed to write store to disk:', e);
    return false;
  }
});

ipcMain.handle('export-backup-file', async (_, { content, defaultFileName } = {}) => {
  try {
    const isTr = currentLang === 'tr';
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: isTr ? 'Yedek Dosyasını Kaydet' : 'Save Backup File',
      defaultPath: defaultFileName || 'gametime-tracker-backup.json',
      filters: [{ name: isTr ? 'GameTime Tracker Yedeği (JSON)' : 'GameTime Tracker Backup (JSON)', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { canceled: true };
    fs.writeFileSync(filePath, String(content || ''), 'utf8');
    return { ok: true, filePath };
  } catch (e) {
    console.error('Failed to export backup file:', e);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('export-stats-png', async (_, payload = {}) => {
  const {
    html = '',
    rootStyle = '',
    themeMode = 'dark',
    bgColor = '#0c0e13',
    width = 1120,
    height = 0,
    posterMode = false,
    copyToClipboard = false,
    defaultFileName = 'gametime-tracker-stats.png'
  } = payload;

  let exportWin = null;
  let tempHtmlPath = null;
  try {
    const isTr = currentLang === 'tr';
    let filePath = null;
    if (!copyToClipboard) {
      const res = await dialog.showSaveDialog(mainWindow, {
        title: isTr ? 'İstatistikleri PNG Olarak Kaydet' : 'Save Statistics as PNG',
        defaultPath: defaultFileName,
        filters: [{ name: 'PNG Image', extensions: ['png'] }]
      });
      if (res.canceled || !res.filePath) return { canceled: true };
      filePath = res.filePath;
    }

    const { pathToFileURL } = require('url');
    const baseHref = pathToFileURL(__dirname).href.replace(/\/?$/, '/');
    const captureW = posterMode
      ? Math.max(340, Math.min(2160, Math.round(Number(width) || 1360)))
      : Math.max(880, Math.min(1600, Math.round(Number(width) || 1120)));
    const posterH = posterMode
      ? Math.max(425, Math.min(2700, Math.round(Number(height) || 1700)))
      : 0;
    const posterZoom = posterMode ? (captureW / 340) : 1;

    const docHtml = posterMode
      ? `<!DOCTYPE html>
<html lang="${isTr ? 'tr' : 'en'}" data-theme-mode="${themeMode === 'light' ? 'light' : 'dark'}" style="${String(rootStyle).replace(/"/g, '&quot;')}">
<head>
  <meta charset="UTF-8" />
  <base href="${baseHref}" />
  <link rel="stylesheet" href="style.css" />
  <style>
    html, body {
      width: 340px !important;
      height: 425px !important;
      min-height: 0 !important;
      overflow: hidden !important;
      padding: 0 !important;
      margin: 0 !important;
      background: ${/^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : '#0c0e13'} !important;
      display: block !important;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
    }
    .export-shell {
      width: 340px;
      height: 425px;
      overflow: hidden;
      padding: 0;
      margin: 0;
    }
    .export-shell > * {
      border-radius: 0 !important;
    }
    .export-shell img {
      image-rendering: high-quality;
    }
  </style>
</head>
<body>
  <div class="export-shell">
    ${html}
  </div>
</body>
</html>`
      : `<!DOCTYPE html>
<html lang="${isTr ? 'tr' : 'en'}" data-theme-mode="${themeMode === 'light' ? 'light' : 'dark'}" style="${String(rootStyle).replace(/"/g, '&quot;')}">
<head>
  <meta charset="UTF-8" />
  <base href="${baseHref}" />
  <link rel="stylesheet" href="style.css" />
  <style>
    html, body {
      height: auto !important;
      min-height: 0 !important;
      overflow: visible !important;
      padding: 0 !important;
      margin: 0 !important;
      background: var(--bg) !important;
      display: block !important;
    }
    .export-shell {
      position: relative;
      width: ${captureW}px;
      padding: 28px 32px 24px;
      box-sizing: border-box;
      overflow: hidden;
    }
    .export-shell .bg-grid,
    .export-shell .bg-glow {
      position: absolute !important;
    }
    .export-shell .stats-page {
      position: relative;
      z-index: 1;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      animation: none !important;
      opacity: 1 !important;
      transform: none !important;
    }
    .export-shell .stats-filters,
    .export-shell #statsDonutBackBtn,
    .export-shell .stats-game-banner-actions,
    .export-shell .stats-heatmap-nav button,
    .export-shell .stats-kpi-open-cue,
    .export-shell .skd-back-btn,
    .export-shell .skd-tabs,
    .export-shell .skd-mh-actions {
      display: none !important;
    }
    .export-shell .stats-game-banner {
      animation: none !important;
    }
    .export-shell .stats-heatmap-wrap {
      overflow: visible !important;
    }
    .export-shell .stats-donut-legend {
      overflow: hidden !important;
    }
    .export-brand-footer {
      position: relative;
      z-index: 1;
      margin-top: 18px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: var(--fc);
      font-size: 0.74rem;
      color: var(--muted);
    }
    .export-brand-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: var(--fd);
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--text);
    }
    .export-brand-left img {
      width: 18px;
      height: 18px;
      border-radius: 4px;
    }
    .export-brand-accent {
      color: var(--accent);
    }
  </style>
</head>
<body>
  <div class="export-shell">
    <div class="bg-grid"></div>
    <div class="bg-glow glow-1"></div>
    <div class="bg-glow glow-2"></div>
    ${html}
  </div>
</body>
</html>`;

    tempHtmlPath = path.join(app.getPath('temp'), `gtt-stats-export-${Date.now()}.html`);
    fs.writeFileSync(tempHtmlPath, docHtml, 'utf8');

    exportWin = new BrowserWindow({
      width: captureW,
      height: posterMode ? posterH : 900,
      useContentSize: true,
      show: false,
      frame: false,
      backgroundColor: /^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : '#0c0e13',
      webPreferences: {
        offscreen: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    await exportWin.loadFile(tempHtmlPath);
    if (posterMode) {
      exportWin.webContents.setZoomFactor(posterZoom);
    }

    const measuredH = await exportWin.webContents.executeJavaScript(`
      (async () => {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const imgs = Array.from(document.querySelectorAll('img'));
        await Promise.race([
          Promise.all(imgs.map(img => {
            if (img.complete) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
            return new Promise(res => {
              img.addEventListener('load', () => {
                if (img.decode) img.decode().catch(() => {}).finally(res);
                else res();
              }, { once: true });
              img.addEventListener('error', res, { once: true });
            });
          })),
          new Promise(res => setTimeout(res, 4000))
        ]);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const shell = document.querySelector('.export-shell');
        return Math.ceil(shell ? shell.getBoundingClientRect().height : document.documentElement.scrollHeight);
      })()
    `);

    const finalH = posterMode ? posterH : Math.max(420, Math.min(8000, Number(measuredH) || 900));
    exportWin.setSize(captureW, finalH);
    exportWin.setContentSize(captureW, finalH);
    if (typeof exportWin.webContents.invalidate === 'function') {
      exportWin.webContents.invalidate();
    }
    await new Promise(resolve => setTimeout(resolve, 220));

    const image = await exportWin.webContents.capturePage();
    if (copyToClipboard) {
      clipboard.writeImage(image);
      return { ok: true, copied: true };
    }
    fs.writeFileSync(filePath, image.toPNG());
    return { ok: true, filePath };
  } catch (e) {
    console.error('Failed to export stats PNG:', e);
    return { ok: false, error: e.message };
  } finally {
    if (exportWin && !exportWin.isDestroyed()) {
      exportWin.destroy();
    }
    if (tempHtmlPath) {
      try { fs.unlinkSync(tempHtmlPath); } catch {}
    }
  }
});

ipcMain.handle('import-backup-file', async () => {
  try {
    const isTr = currentLang === 'tr';
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: isTr ? 'Yedek Dosyası Seç' : 'Select Backup File',
      properties: ['openFile'],
      filters: [{ name: isTr ? 'GameTime Tracker Yedeği (JSON)' : 'GameTime Tracker Backup (JSON)', extensions: ['json'] }]
    });
    if (canceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const filePath = filePaths[0];
    const content = fs.readFileSync(filePath, 'utf8');
    return { ok: true, filePath, content };
  } catch (e) {
    console.error('Failed to import backup file:', e);
    return { ok: false, error: e.message };
  }
});

// Window controls
ipcMain.on('win-minimize', () => mainWindow?.minimize());
ipcMain.on('win-maximize', () => mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize());
ipcMain.on('win-close',    () => {
  if (closeToTray) {
    mainWindow?.hide();
  } else {
    mainWindow?.close();
  }
});
ipcMain.on('tray-update', (_, payload) => {
  if (!tray) return;
  const dict = MAIN_TRANSLATIONS[currentLang] || MAIN_TRANSLATIONS.tr;
  if (typeof payload === 'string') {
    tray.setToolTip(payload || dict.defaultToolTip);
    return;
  }
  if (!payload || typeof payload !== 'object') {
    tray.setToolTip(dict.defaultToolTip);
    return;
  }

  const status = payload.status || 'idle';
  const gameName = payload.gameName || '';
  const timeText = payload.timeText || '';
  trayState = { status, gameName, timeText };

  if (status === 'running' && gameName) {
    tray.setToolTip(`${gameName} — ${timeText} (${dict.running})`);
  } else if (status === 'paused' && gameName) {
    tray.setToolTip(`${gameName} — ${timeText} (${dict.paused})`);
  } else {
    tray.setToolTip(dict.defaultToolTip);
  }

  if (payload.iconDataUrl) {
    const img = nativeImage.createFromDataURL(payload.iconDataUrl);
    if (!img.isEmpty()) {
      tray.setImage(img.resize({ width: 16, height: 16 }));
    }
  } else if (status === 'idle' && baseTrayIcon) {
    tray.setImage(baseTrayIcon);
  }

  let iconsUpdated = false;
  if (payload.menuIcons && typeof payload.menuIcons === 'object') {
    for (const [k, dataUrl] of Object.entries(payload.menuIcons)) {
      if (!dataUrl || cachedMenuIcons[k]) continue;
      const img = nativeImage.createFromDataURL(dataUrl);
      if (!img.isEmpty()) {
        cachedMenuIcons[k] = img.resize({ width: 16, height: 16 });
        iconsUpdated = true;
      }
    }
  }

  const menuKey = getTrayMenuKey();
  if (iconsUpdated || menuKey !== lastTrayMenuKey) {
    updateTrayMenu();
  }
});
ipcMain.on('set-language', (_, lang) => {
  currentLang = lang;
  overlayState.lang = lang || 'tr';
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-state', overlayState);
  }
  if (tray) {
    const dict = MAIN_TRANSLATIONS[currentLang] || MAIN_TRANSLATIONS.tr;
    if (trayState.status === 'running' && trayState.gameName) {
      tray.setToolTip(`${trayState.gameName} — ${trayState.timeText} (${dict.running})`);
    } else if (trayState.status === 'paused' && trayState.gameName) {
      tray.setToolTip(`${trayState.gameName} — ${trayState.timeText} (${dict.paused})`);
    } else {
      tray.setToolTip(dict.defaultToolTip);
    }
    updateTrayMenu();
  }
});

// ─── Overlay IPC ──────────────────────────────────────────────────────────────
ipcMain.on('overlay-update-config', (_, rawCfg) => {
  overlayConfig = normalizeOverlaySettings(rawCfg);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-config', overlayConfig);
  }
  syncOverlayShortcut();
  applyOverlayBounds();
  syncOverlayVisibility();
  updateTrayMenu();
});

ipcMain.on('overlay-update-state', (_, st) => {
  if (!st || typeof st !== 'object') return;
  overlayState = { ...overlayState, ...st };
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-state', getEffectiveOverlayState());
  }
  syncOverlayVisibility();
});

ipcMain.on('overlay-set-preview', (_, opts) => {
  const payload = opts && typeof opts === 'object' ? opts : {};
  overlayPreviewMode = !!payload.preview;
  overlayPreviewState = (overlayPreviewMode && payload.previewState && typeof payload.previewState === 'object')
    ? payload.previewState
    : null;
  setOverlayEditMode(!!payload.editMode);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-state', getEffectiveOverlayState());
  }
});

ipcMain.handle('overlay-get-displays', () => {
  const primaryId = screen.getPrimaryDisplay()?.id;
  const sorted = sortDisplaysForUI(screen.getAllDisplays(), primaryId);
  return sorted.map((d, index) => {
    const scaleFactor = Number.isFinite(d.scaleFactor) && d.scaleFactor > 0 ? d.scaleFactor : 1;
    return {
      id: d.id,
      index: index + 1,
      label: typeof d.label === 'string' ? d.label.trim() : '',
      width: Math.round((d.bounds?.width || 0) * scaleFactor),
      height: Math.round((d.bounds?.height || 0) * scaleFactor),
      isPrimary: d.id === primaryId
    };
  });
});

ipcMain.on('overlay-resize', (_, size) => {
  if (!size || typeof size !== 'object') return;
  const w = Math.max(80, Math.min(900, Math.ceil(Number(size.width) || 0)));
  const h = Math.max(36, Math.min(360, Math.ceil(Number(size.height) || 0)));
  if (w !== overlayContentSize.width || h !== overlayContentSize.height) {
    overlayContentSize = { width: w, height: h };
    applyOverlayBounds();
  }
});

ipcMain.on('overlay-drag-start', () => {
  if (!overlayWindow || overlayWindow.isDestroyed() || !overlayEditMode) return;
  overlayDragOrigin = {
    cursor: screen.getCursorScreenPoint(),
    bounds: overlayWindow.getBounds()
  };
});

ipcMain.on('overlay-drag-move', () => {
  if (!overlayWindow || overlayWindow.isDestroyed() || !overlayEditMode || !overlayDragOrigin) return;
  const cur = screen.getCursorScreenPoint();
  const dx = cur.x - overlayDragOrigin.cursor.x;
  const dy = cur.y - overlayDragOrigin.cursor.y;
  overlayWindow.setBounds({
    x: Math.round(overlayDragOrigin.bounds.x + dx),
    y: Math.round(overlayDragOrigin.bounds.y + dy),
    width: overlayDragOrigin.bounds.width,
    height: overlayDragOrigin.bounds.height
  });
});

ipcMain.on('overlay-drag-end', () => {
  if (!overlayWindow || overlayWindow.isDestroyed() || !overlayEditMode) {
    overlayDragOrigin = null;
    return;
  }
  overlayDragOrigin = null;
  const bounds = overlayWindow.getBounds();
  const displays = screen.getAllDisplays();
  const center = { x: bounds.x + Math.round(bounds.width / 2), y: bounds.y + Math.round(bounds.height / 2) };
  const targetDisplay = screen.getDisplayNearestPoint(center);

  overlayConfig = normalizeOverlaySettings({
    ...overlayConfig,
    position: 'custom',
    customX: bounds.x,
    customY: bounds.y,
    displayId: targetDisplay ? targetDisplay.id : overlayConfig.displayId
  });

  const clamped = computeOverlayBounds(screen.getPrimaryDisplay(), overlayContentSize, overlayConfig, displays);
  overlayConfig = normalizeOverlaySettings({
    ...overlayConfig,
    customX: clamped.x,
    customY: clamped.y
  });
  overlayWindow.setBounds(clamped);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay-position-changed', {
      position: 'custom',
      customX: overlayConfig.customX,
      customY: overlayConfig.customY,
      displayId: overlayConfig.displayId
    });
  }
});

ipcMain.on('overlay-finish-edit', () => {
  setOverlayEditMode(false);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay-edit-ended');
  }
});

ipcMain.on('overlay-suspend-shortcut', (_, suspend) => {
  overlayHotkeySuspended = !!suspend;
  syncOverlayShortcut();
});

ipcMain.handle('overlay-test-shortcut', (_, accelerator) => {
  const check = validateOverlayShortcut(accelerator);
  if (!check.valid) {
    return { ok: false, reason: check.errorCode, normalized: check.normalized };
  }
  const normalized = check.normalized;
  if (normalized === registeredOverlayHotkey) {
    return { ok: true, normalized, warningCode: check.warningCode };
  }
  try {
    const registered = globalShortcut.register(normalized, () => {});
    if (registered) {
      try {
        globalShortcut.unregister(normalized);
      } catch {}
      return { ok: true, normalized, warningCode: check.warningCode };
    }
    return { ok: false, reason: 'in_use', normalized };
  } catch (e) {
    console.warn('Shortcut probe failed:', e.message);
    return { ok: false, reason: 'in_use', normalized };
  }
});
ipcMain.on('open-external', (_, url) => {
  try {
    shell.openExternal(url);
  } catch (e) {
    console.error('Failed to open external link:', e);
  }
});
ipcMain.on('set-startup', (_, { openAtLogin, startMinimized }) => {
  try {
    const args = [];
    if (!app.isPackaged) {
      args.push(app.getAppPath());
    }
    if (startMinimized) {
      args.push('--hidden');
    }
    app.setLoginItemSettings({
      openAtLogin: openAtLogin,
      path: app.getPath('exe'),
      args: args
    });
  } catch (e) {
    console.error('Failed to set login item settings:', e);
  }
});

ipcMain.on('set-close-to-tray', (_, value) => {
  closeToTray = !!value;
});

// ─── Background Game Launch Watcher ───────────────────────────────────────────
function getWatcherExePath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'GameTimeWatcher.exe')
    : path.join(__dirname, 'watcher', 'GameTimeWatcher.exe');
}

function getWatcherConfigPath() {
  return path.join(app.getPath('userData'), 'watcher-config.json');
}

function getWatcherPidPath() {
  return path.join(app.getPath('userData'), 'watcher-app.pid');
}

function writeWatcherPid() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getWatcherPidPath(), String(process.pid), 'utf8');
  } catch (e) {
    console.error('Failed to write watcher PID file:', e);
  }
}

function removeWatcherPid() {
  try {
    const pidPath = getWatcherPidPath();
    if (fs.existsSync(pidPath)) {
      fs.unlinkSync(pidPath);
    }
  } catch (e) {
    console.error('Failed to remove watcher PID file:', e);
  }
}

function writeWatcherConfig(enabled) {
  const userData = app.getPath('userData');
  fs.mkdirSync(userData, { recursive: true });
  const args = [];
  if (!app.isPackaged) {
    args.push(app.getAppPath());
  }
  args.push('--hidden');

  const cfg = {
    enabled: !!enabled,
    gamesFile: path.join(userData, 'gtt_games_v4.json'),
    pidFile: getWatcherPidPath(),
    appExe: app.getPath('exe'),
    appArgs: args,
    pollIntervalMs: 3000
  };
  fs.writeFileSync(getWatcherConfigPath(), JSON.stringify(cfg, null, 2), 'utf8');
}

function setWatcherStartupRegistry(enabled) {
  if (process.platform !== 'win32') return;
  const runKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const valueName = 'GameTimeTrackerWatcher';
  if (enabled) {
    const watcherExe = getWatcherExePath();
    const configPath = getWatcherConfigPath();
    const cmdValue = `"${watcherExe}" --config "${configPath}"`;
    execFile('reg', ['add', runKey, '/v', valueName, '/t', 'REG_SZ', '/d', cmdValue, '/f'], { windowsHide: true }, (err) => {
      if (err) console.error('Failed to add watcher startup registry key:', err);
    });
  } else {
    execFile('reg', ['delete', runKey, '/v', valueName, '/f'], { windowsHide: true }, () => {});
  }
}

function startWatcherProcess() {
  if (process.platform !== 'win32') return;
  const watcherExe = getWatcherExePath();
  if (!fs.existsSync(watcherExe)) {
    console.warn('Watcher executable not found:', watcherExe);
    return;
  }
  try {
    const child = spawn(watcherExe, ['--config', getWatcherConfigPath()], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
  } catch (e) {
    console.error('Failed to start watcher process:', e);
  }
}

function stopWatcherProcess() {
  if (process.platform !== 'win32') return;
  execFile('taskkill', ['/F', '/IM', 'GameTimeWatcher.exe'], { windowsHide: true }, () => {});
}

function syncAutoLaunchOnGame(enabled) {
  autoLaunchOnGameEnabled = !!enabled;
  if (process.platform !== 'win32') return;
  try {
    writeWatcherConfig(autoLaunchOnGameEnabled);
    setWatcherStartupRegistry(autoLaunchOnGameEnabled);
    if (autoLaunchOnGameEnabled) {
      startWatcherProcess();
    } else {
      stopWatcherProcess();
    }
  } catch (e) {
    console.error('Failed to sync autoLaunchOnGame:', e);
  }
}

ipcMain.on('set-auto-launch-on-game', (_, value) => {
  syncAutoLaunchOnGame(!!value);
});

ipcMain.on('set-watchable-games', (_, val) => {
  const shouldWatch = !!val;
  if (shouldWatch) {
    startPoller();
  } else {
    stopPoller();
  }
});

const CONTEXT_TRANSLATIONS = {
  tr: {
    launch: '🚀 Oyunu Başlat',
    openLocation: '📂 Dosya Konumunu Aç',
    changeIcon: '🎨 Özel Simge Seç...',
    resetIcon: '🔄 Simgeyi Sıfırla',
    changeColor: '🖌️ Vurgu Rengini Değiştir',
    rename: '✏️ Oyunu Yeniden Adlandır',
    clearSessions: '🗑️ Oturum Geçmişini Temizle',
    deleteGame: '❌ Oyunu Sil'
  },
  en: {
    launch: '🚀 Launch Game',
    openLocation: '📂 Open File Location',
    changeIcon: '🎨 Choose Custom Icon...',
    resetIcon: '🔄 Reset Icon',
    changeColor: '🖌️ Change Accent Color',
    rename: '✏️ Rename Game',
    clearSessions: '🗑️ Clear Session History',
    deleteGame: '❌ Delete Game'
  }
};

ipcMain.handle('launch-game', async (_, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const gameDir = path.dirname(filePath);
    
    // Try to launch the game executable directly to preserve the working directory (cwd)
    const child = spawn(filePath, [], {
      cwd: gameDir,
      detached: true,
      stdio: 'ignore'
    });
    
    child.on('error', (err) => {
      console.error('Direct spawn failed, falling back to explorer.exe:', err);
      // Fallback to explorer.exe if direct spawn fails (e.g. permission issues or special file types)
      const fallbackChild = spawn('explorer.exe', [filePath], {
        cwd: gameDir,
        detached: true,
        stdio: 'ignore'
      });
      fallbackChild.unref();
    });

    child.unref();
    return true;
  } catch (e) {
    console.error('Failed to launch game directly:', e);
    try {
      shell.openPath(filePath);
      return true;
    } catch (err2) {
      return false;
    }
  }
});

ipcMain.handle('open-file-location', async (_, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  } catch (e) {
    console.error('Failed to open file location:', e);
    return false;
  }
});

ipcMain.handle('select-custom-icon', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [
        { name: 'Simge Dosyaları', extensions: ['png', 'jpg', 'jpeg', 'ico', 'exe'] }
      ]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).toLowerCase();
    
    if (ext === '.exe') {
      const icon = await app.getFileIcon(filePath, { size: 'normal' });
      return { icon: icon.toDataURL(), path: filePath };
    } else {
      const buffer = fs.readFileSync(filePath);
      const mimeType = ext === '.png' ? 'image/png' : ext === '.ico' ? 'image/x-icon' : 'image/jpeg';
      const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
      return { icon: dataUrl, path: filePath };
    }
  } catch (e) {
    console.error('Failed to select custom icon:', e);
    return null;
  }
});

ipcMain.handle('select-exe-path', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [
        { name: 'Oyun Çalıştırılabilir Dosyası', extensions: ['exe'] }
      ]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  } catch (e) {
    console.error('Failed to select exe path:', e);
    return null;
  }
});

ipcMain.on('show-game-context-menu', (event, gameId) => {
  const dict = CONTEXT_TRANSLATIONS[currentLang] || CONTEXT_TRANSLATIONS.tr;
  const menu = Menu.buildFromTemplate([
    { label: dict.launch, click: () => event.sender.send('game-menu-action', { action: 'launch', gameId }) },
    { label: dict.openLocation, click: () => event.sender.send('game-menu-action', { action: 'open-location', gameId }) },
    { type: 'separator' },
    { label: dict.changeIcon, click: () => event.sender.send('game-menu-action', { action: 'change-icon', gameId }) },
    { label: dict.resetIcon, click: () => event.sender.send('game-menu-action', { action: 'reset-icon', gameId }) },
    { label: dict.changeColor, click: () => event.sender.send('game-menu-action', { action: 'change-color', gameId }) },
    { type: 'separator' },
    { label: dict.rename, click: () => event.sender.send('game-menu-action', { action: 'rename', gameId }) },
    { label: dict.clearSessions, click: () => event.sender.send('game-menu-action', { action: 'clear-sessions', gameId }) },
    { label: dict.deleteGame, click: () => event.sender.send('game-menu-action', { action: 'delete', gameId }) }
  ]);
  menu.popup({ window: BrowserWindow.fromWebContents(event.sender) });
});

ipcMain.handle('get-file-icon', async (_, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const icon = await app.getFileIcon(filePath, { size: 'normal' });
    return icon.toDataURL();
  } catch (e) {
    return null;
  }
});

ipcMain.handle('fetch-image-data-url', async (_, imageUrl) => {
  try {
    if (!imageUrl || typeof imageUrl !== 'string') return null;
    if (imageUrl.startsWith('data:image/')) return imageUrl;

    let parsed;
    try {
      parsed = new URL(imageUrl);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    };
    if (parsed.hostname.toLowerCase().endsWith('howlongtobeat.com')) {
      headers['Referer'] = 'https://howlongtobeat.com/';
      headers['Origin'] = 'https://howlongtobeat.com';
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let res;
    try {
      const fetchFn = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
      res = await fetchFn(imageUrl, { headers, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }

    if (!res || !res.ok) return null;

    const contentTypeHeader = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    let mimeType = contentTypeHeader;
    if (!mimeType.startsWith('image/')) {
      const lowerPath = parsed.pathname.toLowerCase();
      if (lowerPath.endsWith('.png')) mimeType = 'image/png';
      else if (lowerPath.endsWith('.webp')) mimeType = 'image/webp';
      else if (lowerPath.endsWith('.gif')) mimeType = 'image/gif';
      else if (lowerPath.endsWith('.ico')) mimeType = 'image/x-icon';
      else if (lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg')) mimeType = 'image/jpeg';
      else return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    if (!arrayBuffer || arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 10 * 1024 * 1024) {
      return null;
    }
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return `data:${mimeType};base64,${base64}`;
  } catch (e) {
    console.warn('Failed to fetch image data URL:', e.message);
    return null;
  }
});

ipcMain.handle('find-process-path', (_, exeName) =>
  new Promise(resolve => {
    if (process.platform !== 'win32') return resolve(null);
    const safeExe = exeName.replace(/[^a-zA-Z0-9._-]/g, '');
    if (!safeExe) return resolve(null);
    const standardizedExe = safeExe.toLowerCase().endsWith('.exe') ? safeExe : safeExe + '.exe';
    const nameWithoutExt = standardizedExe.replace(/\.exe$/i, '');
    const script = `
$exeName = '${standardizedExe}'
$nameNoExt = '${nameWithoutExt}'
$directPath = (Get-Process -Name $nameNoExt -ErrorAction SilentlyContinue).Path
if ($directPath) {
    Write-Output $directPath
    exit
}

$paths = @()
$steamPath = (Get-ItemProperty -Path 'HKCU:\\Software\\Valve\\Steam' -ErrorAction SilentlyContinue).SteamPath
if ($steamPath) {
    $paths += $steamPath
    $libFile = Join-Path $steamPath 'steamapps\\libraryfolders.vdf'
    if (Test-Path $libFile) {
        $libs = Get-Content $libFile | Select-String '"path"' | ForEach-Object { $_.Line.Split('"')[3].Replace('\\\\', '\\') }
        $paths += $libs
    }
}

$epicPath = "$env:ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests"
if (Test-Path $epicPath) {
    Get-ChildItem -Path $epicPath -Filter '*.item' | ForEach-Object {
        $json = Get-Content $_.FullName -Raw | ConvertFrom-Json -ErrorAction SilentlyContinue
        if ($json -and $json.InstallLocation) {
            $paths += $json.InstallLocation
        }
    }
}

$drives = Get-Volume | Where-Object DriveLetter | ForEach-Object { $_.DriveLetter + ':\\' }
$commonDirs = @('Games', 'GOG Games', 'GOG Galaxy', 'SteamLibrary', 'Program Files', 'Program Files (x86)', 'Riot Games', 'XboxGames')
foreach ($drive in $drives) {
    foreach ($dir in $commonDirs) {
        $fullDir = Join-Path $drive $dir
        if (Test-Path $fullDir) {
            $paths += $fullDir
        }
    }
}

$found = $null
foreach ($p in ($paths | Select-Object -Unique)) {
    if (Test-Path $p) {
        $found = Get-ChildItem -Path $p -Filter $exeName -Recurse -Depth 3 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName -First 1
        if ($found) { break }
    }
}

if ($found) {
    Write-Output $found
}
`;
    const buffer = Buffer.from(script, 'utf16le');
    const base64 = buffer.toString('base64');
    exec(`powershell -NoProfile -NonInteractive -EncodedCommand ${base64}`, { windowsHide: true }, (err, stdout) => {
      resolve(err ? null : stdout.trim());
    });
  })
);

ipcMain.handle('get-child-processes', (_, parentExeName) =>
  new Promise(resolve => {
    if (process.platform !== 'win32') return resolve([]);
    const safeExe = parentExeName.replace(/[^a-zA-Z0-9._ -]/g, '').trim();
    if (!safeExe) return resolve([]);
    const nameWithoutExt = safeExe.replace(/\.exe$/i, '');
    const script = `
$parentName = '${nameWithoutExt.replace(/'/g, "''")}'
$parents = Get-Process -Name $parentName -ErrorAction SilentlyContinue
if (-not $parents) {
    Write-Output "[]"
    exit
}
$pids = $parents.Id
$query = "SELECT ProcessId, Name, ExecutablePath FROM Win32_Process WHERE " + (($pids | ForEach-Object { "ParentProcessId = $_" }) -join " OR ")
$children = Get-WmiObject -Query $query -ErrorAction SilentlyContinue
if (-not $children) {
    Write-Output "[]"
    exit
}
$result = @()
foreach ($c in $children) {
    $hasWin = $false
    try {
        $gp = Get-Process -Id $c.ProcessId -ErrorAction SilentlyContinue
        if ($gp -and $gp.MainWindowHandle -ne [IntPtr]::Zero) { $hasWin = $true }
    } catch {}
    $result += [PSCustomObject]@{
        name = $c.Name
        path = $c.ExecutablePath
        hasWindow = $hasWin
    }
}
Write-Output (ConvertTo-Json -InputObject @($result) -Compress)
`;
    const buffer = Buffer.from(script, 'utf16le');
    const base64 = buffer.toString('base64');
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', base64], { windowsHide: true, timeout: 6000 }, (err, stdout) => {
      if (err) return resolve([]);
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(Array.isArray(parsed) ? parsed : [parsed]);
      } catch (e) {
        resolve([]);
      }
    });
  })
);

ipcMain.handle('check-game-running', (_, { exeName, gamePath }) =>
  new Promise(resolve => {
    if (process.platform !== 'win32') return resolve({ running: false });
    const safeExe = exeName ? exeName.replace(/[^a-zA-Z0-9._ -]/g, '').trim() : '';
    const standardizedExe = safeExe.toLowerCase().endsWith('.exe') ? safeExe : (safeExe ? safeExe + '.exe' : '');
    const nameWithoutExt = standardizedExe.replace(/\.exe$/i, '');
    
    let script = '';
    if (gamePath) {
      const pathNorm = gamePath.replace(/\//g, '\\');
      const lastSlash = pathNorm.lastIndexOf('\\');
      const gameDir = lastSlash >= 0 ? pathNorm.substring(0, lastSlash + 1) : '';
      
      if (gameDir) {
        script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ProcessPathHelper {
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern IntPtr OpenProcess(int dwDesiredAccess, bool bInheritHandle, int dwProcessId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Auto)]
  public static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool CloseHandle(IntPtr hObject);

  public static string GetProcessPath(int pid) {
    IntPtr hProcess = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    if (hProcess != IntPtr.Zero) {
      try {
        var sb = new StringBuilder(1024);
        int size = sb.Capacity;
        if (QueryFullProcessImageName(hProcess, 0, sb, ref size)) {
          return sb.ToString();
        }
      } finally {
        CloseHandle(hProcess);
      }
    }
    return "";
  }
}
"@ -ErrorAction SilentlyContinue

$gameDir = '${gameDir.replace(/'/g, "''")}'
$exeName = '${standardizedExe.replace(/'/g, "''")}'
$nameNoExt = '${nameWithoutExt.replace(/'/g, "''")}'
$ignored = @('cmd.exe', 'powershell.exe', 'conhost.exe', 'explorer.exe', 'wmic.exe', 'tasklist.exe', 'bash.exe', 'wsl.exe', 'crashreporter.exe', 'crashreportclient.exe', 'unitycrashhandler64.exe', 'unitycrashhandler32.exe', 'werfault.exe', 'unins000.exe', 'uninstall.exe', 'setup.exe')
$ignoredPattern = '(crash|bugsplat|webhelper|cefsharp|cefprocess|webengine|anticheat|battleye|beservice|bedaisy|redist|dxsetup|updater|overlay)'

# 1. Fast check if direct process is running by name
if ($nameNoExt) {
    $proc = Get-Process -Name $nameNoExt -ErrorAction SilentlyContinue
    if ($proc) {
        $res = @{ running = $true; exeName = $exeName }
        Write-Output (ConvertTo-Json -InputObject $res -Compress)
        exit
    }
}

# 2. Deeper folder-based check (using C# helper for elevated processes)
$runningInDir = @()
foreach ($p in Get-Process) {
    $name = $p.ProcessName.ToLowerInvariant() + ".exe"
    if ($ignored -contains $name -or $name -match $ignoredPattern) { continue }
    
    $path = [ProcessPathHelper]::GetProcessPath($p.Id)
    if ($path -and $path.StartsWith($gameDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        $runningInDir += [PSCustomObject]@{
            Name = $p.ProcessName + ".exe"
            Path = $path
            HasWindow = ($p.MainWindowHandle -ne [IntPtr]::Zero)
        }
    }
}

if ($runningInDir) {
    $procArray = @($runningInDir)
    $windowed = $procArray | Where-Object { $_.HasWindow } | Select-Object -First 1
    $act = if ($windowed) { $windowed } else { $procArray[0] }
    $res = @{ running = $true; exeName = $act.Name }
    Write-Output (ConvertTo-Json -InputObject $res -Compress)
} else {
    $res = @{ running = $false }
    Write-Output (ConvertTo-Json -InputObject $res -Compress)
}
`;
      }
    }
    
    if (!script) {
      if (!nameWithoutExt) {
        return resolve({ running: false });
      }
      script = `
$nameNoExt = '${nameWithoutExt.replace(/'/g, "''")}'
$proc = Get-Process -Name $nameNoExt -ErrorAction SilentlyContinue
if ($proc) {
    $res = @{ running = $true; exeName = '${standardizedExe.replace(/'/g, "''")}' }
    Write-Output (ConvertTo-Json -InputObject $res -Compress)
} else {
    $res = @{ running = $false }
    Write-Output (ConvertTo-Json -InputObject $res -Compress)
}
`;
    }

    const buffer = Buffer.from(script, 'utf16le');
    const base64 = buffer.toString('base64');
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', base64], { windowsHide: true, timeout: 8000 }, (err, stdout) => {
      if (err) return resolve({ running: false });
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(parsed && typeof parsed.running === 'boolean' ? parsed : { running: false });
      } catch (e) {
        resolve({ running: false });
      }
    });
  })
);



let hltbAuthData = null;

async function getHltbAuthData(forceRefresh = false) {
  const HLTB_BASE_URL = 'https://howlongtobeat.com';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Referer': HLTB_BASE_URL,
    'Origin': HLTB_BASE_URL
  };

  const now = Date.now();
  if (!forceRefresh && hltbAuthData && (now - hltbAuthData.timestamp < 10 * 60 * 1000)) {
    return hltbAuthData;
  }

  const initUrl = `${HLTB_BASE_URL}/api/search/site/init?t=${now}`;
  const initRes = await fetch(initUrl, { headers });
  if (!initRes.ok) {
    throw new Error(`Init failed with status ${initRes.status}`);
  }
  const initData = await initRes.json();
  if (!initData || !initData.token) {
    throw new Error('Invalid HLTB init token data');
  }

  hltbAuthData = {
    token: initData.token,
    hpKey: initData.hpKey || null,
    hpVal: initData.hpVal || null,
    timestamp: now
  };
  return hltbAuthData;
}

ipcMain.handle('fetch-hltb-time', async (event, gameName) => {
  if (!gameName || !gameName.trim()) return [];

  const HLTB_BASE_URL = 'https://howlongtobeat.com';
  const baseHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Referer': HLTB_BASE_URL,
    'Origin': HLTB_BASE_URL
  };

  const executeSearch = async (auth) => {
    const searchTerms = gameName.trim().split(/\s+/);
    const payload = {
      searchType: "games",
      searchTerms: searchTerms,
      searchPage: 1,
      size: 20,
      searchOptions: {
        games: {
          userId: 0,
          platform: "",
          sortCategory: "popular",
          rangeCategory: "main",
          rangeTime: { min: null, max: null },
          gameplay: { perspective: "", flow: "", genre: "" },
          modifier: ""
        },
        users: { sortCategory: "postcount" },
        lists: { sortCategory: "follows" },
        filter: "",
        sort: 0,
        randomizer: 0
      },
      useCache: true
    };

    if (auth.hpKey && auth.hpVal) {
      payload[auth.hpKey] = auth.hpVal;
    }

    const searchHeaders = {
      ...baseHeaders,
      'Content-Type': 'application/json',
      'x-auth-token': auth.token
    };

    if (auth.hpKey && auth.hpVal) {
      searchHeaders['x-hp-key'] = auth.hpKey;
      searchHeaders['x-hp-val'] = auth.hpVal;
    }

    return await fetch(`${HLTB_BASE_URL}/api/search/site`, {
      method: 'POST',
      headers: searchHeaders,
      body: JSON.stringify(payload)
    });
  };

  try {
    let auth = await getHltbAuthData(false);
    let searchRes = await executeSearch(auth);

    // If token expired or rejected (403), refresh token once and retry
    if (searchRes.status === 403) {
      auth = await getHltbAuthData(true);
      searchRes = await executeSearch(auth);
    }

    if (!searchRes.ok) {
      throw new Error(`Search failed with status ${searchRes.status}`);
    }

    const result = await searchRes.json();
    return result.data || [];
  } catch (e) {
    console.error('Error fetching from HLTB:', e);
    return null;
  }
});

ipcMain.handle('fetch-game-ratings', async (event, gameName) => {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
  };

  const getMetacriticSlug = (name) => {
    return name.toLowerCase()
               .replace(/[^a-z0-9\s-]/g, '')
               .trim()
               .replace(/\s+/g, '-')
               .replace(/-+/g, '-');
  };

  try {
    const slug = getMetacriticSlug(gameName);
    let url = `https://www.metacritic.com/game/${slug}/`;
    let res = await fetch(url, { headers });
    
    if (res.status === 404) {
      const searchUrl = `https://www.metacritic.com/search/game/${encodeURIComponent(gameName)}/results`;
      const searchRes = await fetch(searchUrl, { headers });
      if (searchRes.ok) {
        const searchHtml = await searchRes.text();
        const match = searchHtml.match(/href="(\/game\/[^"]+)"/i);
        if (match) {
          url = `https://www.metacritic.com${match[1]}`;
          res = await fetch(url, { headers });
        }
      }
    }

    if (!res.ok) return null;
    const html = await res.text();

    // 1. Extract metascore
    let metascore = null;
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (ldMatch) {
      try {
        const data = JSON.parse(ldMatch[1]);
        if (data.aggregateRating && data.aggregateRating.ratingValue) {
          metascore = parseInt(data.aggregateRating.ratingValue);
        }
      } catch (e) {}
    }
    if (!metascore) {
      const metaBlock = html.match(/data-testid="global-score-header">Metascore[\s\S]*?data-testid="global-score-value">([\d.]+)/i);
      if (metaBlock) metascore = parseInt(metaBlock[1]);
    }

    // 2. Extract user score
    let userscore = null;
    const userBlock = html.match(/data-testid="global-score-header">User score[\s\S]*?data-testid="global-score-value">([\d.]+)/i);
    if (userBlock) userscore = parseFloat(userBlock[1]);

    // 3. Extract IGN score and direct review URL (Try direct IGN game page first)
    let ignscore = null;
    let ignUrl = null;
    let ignFetchedDirect = false;

    const getIgnSlugs = (name) => {
      const slugs = [];
      const cleaned = name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim();
      
      // 1. Standard slug: spaces replaced by hyphens
      slugs.push(cleaned.replace(/\s+/g, '-').replace(/-+/g, '-'));
      
      // 2. F1 games optimization: "f 1" or "f-1" to "f1"
      const f1Cleaned = cleaned.replace(/f\s*1/gi, 'f1');
      slugs.push(f1Cleaned.replace(/\s+/g, '-').replace(/-+/g, '-'));
      
      // 3. Completely compressed: no spaces/hyphens
      slugs.push(cleaned.replace(/[\s-]+/g, ''));

      return [...new Set(slugs)];
    };

    try {
      const ignSlugs = getIgnSlugs(gameName);
      for (const ignSlug of ignSlugs) {
        const ignDirectUrl = `https://www.ign.com/games/${ignSlug}`;
        const ignRes = await fetch(ignDirectUrl, { headers });
        if (ignRes.ok) {
          const ignHtml = await ignRes.text();
          const ldMatch = ignHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
          if (ldMatch) {
            const ldData = JSON.parse(ldMatch[1]);
            if (ldData.review) {
              if (ldData.review.reviewRating && ldData.review.reviewRating.ratingValue !== undefined) {
                ignscore = Math.round(parseFloat(ldData.review.reviewRating.ratingValue) * 10);
              }
              if (ldData.review.url) {
                ignUrl = ldData.review.url.replace(/^https?:\/\/(?:www\.)?ign\.comhttps?:\/\/(?:www\.)?ign\.com/i, 'https://www.ign.com');
              }
              ignFetchedDirect = true;
              break;
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to fetch direct IGN rating:', e);
    }

    // Fall back to Metacritic critic reviews if direct IGN page did not succeed
    if (!ignFetchedDirect) {
      const criticUrl = url.endsWith('/') ? url + 'critic-reviews/' : url + '/critic-reviews/';
      try {
        const criticRes = await fetch(criticUrl, { headers });
        if (criticRes.ok) {
          const criticHtml = await criticRes.text();
          const ignMatch = criticHtml.match(/<span>(\d+)<\/span><\/div><\/div>\s*IGN/i);
          if (ignMatch) ignscore = parseInt(ignMatch[1]);

          const ignUrlMatch = criticHtml.match(/"(https?:\/\/(?:www\.)?ign\.com\/[^"]+)"/i);
          if (ignUrlMatch) ignUrl = ignUrlMatch[1];
        }
      } catch (e) {
        console.error('Failed to fetch critic reviews in IPC:', e);
      }
    }

    // 4. Extract OpenCritic ratings (score, recommended percent, and game reviews page URL)
    let opencriticScore = null;
    let opencriticPercent = null;
    let opencriticUrl = null;

    try {
      const ocQueryUrl = `https://search.yahoo.com/search?q=site:opencritic.com/game+${encodeURIComponent(gameName)}`;
      const ocSearchRes = await fetch(ocQueryUrl, { headers });
      if (ocSearchRes.ok) {
        const ocSearchHtml = await ocSearchRes.text();
        // Match both normal and URL-encoded versions
        const ocMatch = ocSearchHtml.match(/opencritic\.com%2fgame%2f(\d+)%2f([a-zA-Z0-9-]+)/i) ||
                        ocSearchHtml.match(/opencritic\.com\/game\/(\d+)\/([a-zA-Z0-9-]+)/i);
        if (ocMatch) {
          opencriticUrl = `https://opencritic.com/game/${ocMatch[1]}/${ocMatch[2]}`;
          const ocRes = await fetch(opencriticUrl, { headers });
          if (ocRes.ok) {
            const ocHtml = await ocRes.text();
            
            // 4.1 Parse score from JSON-LD
            const ocLdMatches = ocHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi);
            if (ocLdMatches) {
              for (const ldBlock of ocLdMatches) {
                try {
                  const cleanJson = ldBlock.replace(/<\/?script[^>]*>/gi, '').trim();
                  const data = JSON.parse(cleanJson);
                  if (data['@type'] === 'VideoGame' && data.aggregateRating && data.aggregateRating.ratingValue !== undefined) {
                    opencriticScore = parseInt(data.aggregateRating.ratingValue);
                  }
                } catch (e) {}
              }
            }
            
            // Fallback for score to description
            if (!opencriticScore) {
              const ocOgDescMatch = ocHtml.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i) ||
                                  ocHtml.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
              if (ocOgDescMatch) {
                const desc = ocOgDescMatch[1];
                const scoreMatch = desc.match(/overall average score of (\d+)/i) || desc.match(/average score of (\d+)/i);
                if (scoreMatch) opencriticScore = parseInt(scoreMatch[1]);
              }
            }

            // 4.2 Parse recommended percentage
            const ocRecommendMatch = ocHtml.match(/recommended by (\d+)%/i);
            if (ocRecommendMatch) {
              opencriticPercent = parseInt(ocRecommendMatch[1]);
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to fetch OpenCritic rating:', e);
    }

    return { metascore, userscore, ignscore, url, ignUrl, opencriticScore, opencriticPercent, opencriticUrl };
  } catch (err) {
    console.error('Error fetching game ratings in IPC:', err);
    return null;
  }
});

ipcMain.handle('fetch-hltb-dlcs', async (event, gameId) => {
  const HLTB_BASE_URL = 'https://howlongtobeat.com';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Referer': HLTB_BASE_URL,
    'Origin': HLTB_BASE_URL
  };

  try {
    const url = `${HLTB_BASE_URL}/game/${gameId}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      throw new Error(`Failed to fetch game details with status ${res.status}`);
    }
    const html = await res.text();
    const nextDataPattern = /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/;
    const match = html.match(nextDataPattern);
    if (!match) {
      throw new Error('Could not find __NEXT_DATA__ script in HTML');
    }
    const data = JSON.parse(match[1]);
    const gameObj = data.props?.pageProps?.game?.data;
    if (gameObj && gameObj.relationships) {
      const dlcs = gameObj.relationships.filter(r => r.game_type === 'dlc');
      if (!dlcs.length) return [];

      const dlcResults = await Promise.all(dlcs.map(async (d) => {
        let image = null;
        let comp_main = 0;
        let comp_plus = 0;
        let comp_100 = 0;
        let review_score = 0;
        try {
          const dlcRes = await fetch(`${HLTB_BASE_URL}/game/${d.game_id}`, { headers });
          if (dlcRes.ok) {
            const dlcHtml = await dlcRes.text();
            const dlcMatch = dlcHtml.match(nextDataPattern);
            if (dlcMatch) {
              const dlcData = JSON.parse(dlcMatch[1]);
              const dlcGame = dlcData.props?.pageProps?.game?.data?.game?.[0];
              if (dlcGame) {
                if (dlcGame.game_image) image = dlcGame.game_image;
                if (dlcGame.comp_main) comp_main = dlcGame.comp_main;
                if (dlcGame.comp_plus) comp_plus = dlcGame.comp_plus;
                if (dlcGame.comp_100) comp_100 = dlcGame.comp_100;
                if (dlcGame.review_score) review_score = dlcGame.review_score;
              }
            }
          }
        } catch (imgErr) {
          console.warn(`Failed to fetch DLC details for ${d.game_name} (${d.game_id}):`, imgErr.message);
        }
        return {
          id: d.game_id,
          name: d.game_name,
          image: image,
          comp_main: comp_main || 0,
          comp_plus: comp_plus || 0,
          comp_100: comp_100 || 0,
          review_score: review_score || 0
        };
      }));

      return dlcResults;
    }
    return [];
  } catch (e) {
    console.error('Error fetching game details/DLCs from HLTB:', e);
    return [];
  }
});

ipcMain.handle('fetch-hltb-game-details', async (event, hltbId) => {
  const HLTB_BASE_URL = 'https://howlongtobeat.com';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Referer': HLTB_BASE_URL,
    'Origin': HLTB_BASE_URL
  };

  try {
    const url = `${HLTB_BASE_URL}/game/${hltbId}`;
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    const html = await res.text();
    const nextDataPattern = /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/;
    const match = html.match(nextDataPattern);
    if (!match) return null;
    const data = JSON.parse(match[1]);
    const dlcGame = data.props?.pageProps?.game?.data?.game?.[0];
    if (!dlcGame) return null;
    return {
      id: dlcGame.game_id,
      name: dlcGame.game_name,
      main: dlcGame.comp_main || 0,
      plus: dlcGame.comp_plus || 0,
      completionist: dlcGame.comp_100 || 0,
      image: dlcGame.game_image || null,
      rating: dlcGame.review_score || 0
    };
  } catch (e) {
    console.error('Error fetching HLTB game details:', e);
    return null;
  }
});

// ─── Tray ─────────────────────────────────────────────────────────────────────
function createTray() {
  try {
    const iconPath = process.platform === 'win32' && fs.existsSync(path.join(__dirname, 'icon.ico'))
      ? path.join(__dirname, 'icon.ico')
      : path.join(__dirname, 'icon.png');
    const img = nativeImage.createFromPath(iconPath);
    baseTrayIcon = img.resize({ width: 16, height: 16 });
    tray = new Tray(baseTrayIcon);
    updateTrayMenu();
    tray.on('click', () => { mainWindow?.show(); mainWindow?.focus(); });
  } catch (err) {
    console.error('Failed to initialize tray:', err);
  }
}

function getTrayMenuKey() {
  return `${currentLang}|${trayState.status}|${trayState.gameName}|${Object.keys(cachedMenuIcons).length}|${overlayConfig.enabled ? 1 : 0}`;
}

function updateTrayMenu() {
  if (!tray) return;
  const dict = MAIN_TRANSLATIONS[currentLang] || MAIN_TRANSLATIONS.tr;
  const template = [];
  if ((trayState.status === 'running' || trayState.status === 'paused') && trayState.gameName) {
    const statusLabel = trayState.status === 'running' ? dict.running : dict.paused;
    const statusItem = {
      label: `${trayState.gameName} — ${statusLabel}`,
      enabled: false
    };
    if (cachedMenuIcons[trayState.status]) {
      statusItem.icon = cachedMenuIcons[trayState.status];
    }
    template.push(statusItem, { type: 'separator' });
  } else {
    tray.setToolTip(dict.defaultToolTip);
  }

  const openItem = { label: dict.open, click: () => { mainWindow?.show(); mainWindow?.focus(); } };
  if (cachedMenuIcons.open) openItem.icon = cachedMenuIcons.open;

  const overlayItem = {
    label: dict.overlay,
    type: 'checkbox',
    checked: !!overlayConfig.enabled,
    click: () => toggleOverlayFromMain()
  };

  const exitItem = { label: dict.exit, click: () => app.quit() };
  if (cachedMenuIcons.exit) exitItem.icon = cachedMenuIcons.exit;

  template.push(openItem, overlayItem, { type: 'separator' }, exitItem);
  tray.setContextMenu(Menu.buildFromTemplate(template));
  lastTrayMenuKey = getTrayMenuKey();
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  // Set headers for HLTB to prevent hotlink/origin 403 blocks on images
  if (session && session.defaultSession) {
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ['*://howlongtobeat.com/*', '*://*.howlongtobeat.com/*'] },
      (details, callback) => {
        details.requestHeaders['Referer'] = 'https://howlongtobeat.com/';
        details.requestHeaders['Origin'] = 'https://howlongtobeat.com';
        details.requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
        callback({ requestHeaders: details.requestHeaders });
      }
    );
  }

  writeWatcherPid();
  createWindow();
  createTray();
  startIdlePoller();
  syncOverlayShortcut();

  screen.on('display-metrics-changed', applyOverlayBounds);
  screen.on('display-added', applyOverlayBounds);
  screen.on('display-removed', applyOverlayBounds);

  // Power monitor events for PC shutdown, sleep/suspend, and lock
  powerMonitor.on('suspend', () => {
    mainWindow?.webContents.send('power-event', 'suspend');
  });
  powerMonitor.on('shutdown', () => {
    mainWindow?.webContents.send('power-event', 'shutdown');
  });
  powerMonitor.on('lock-screen', () => {
    mainWindow?.webContents.send('power-event', 'lock-screen');
  });
  powerMonitor.on('resume', () => {
    if (!idleProcess || idleProcess.killed) startIdlePoller();
    if (processPoller) pollProcessesNow();
  });
  powerMonitor.on('unlock-screen', () => {
    if (!idleProcess || idleProcess.killed) startIdlePoller();
    if (processPoller) pollProcessesNow();
  });

  // Auto check for updates on startup (delay to let app load) - silent
  setTimeout(() => {
    isManualCheck = false;
    autoUpdater.checkForUpdates().catch(err => {
      console.log('Silent auto-update check failed:', err.message);
    });
  }, 5000);
});

app.on('before-quit', () => {
  app.isQuitting = true;
  removeWatcherPid();
  try {
    globalShortcut.unregisterAll();
  } catch {}
  destroyOverlayWindow();
  if (autoLaunchOnGameEnabled) {
    try {
      writeWatcherConfig(true);
      startWatcherProcess();
    } catch (e) {
      console.error('Failed to ensure watcher on quit:', e);
    }
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('power-event', 'quit');
  }
  clearInterval(processPoller);
  idleProcess?.kill();
  mainWindow?.removeAllListeners('close');
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ─── Auto Updater Events & IPC ────────────────────────────────────────────────
autoUpdater.autoDownload = true;

autoUpdater.on('checking-for-update', () => {
  if (isManualCheck) {
    mainWindow?.webContents.send('update-status', { status: 'checking' });
  }
});

autoUpdater.on('update-available', (info) => {
  mainWindow?.webContents.send('update-status', { status: 'available', version: info.version });
});

autoUpdater.on('update-not-available', () => {
  if (isManualCheck) {
    mainWindow?.webContents.send('update-status', { status: 'not-available' });
  }
});

autoUpdater.on('error', (err) => {
  if (isManualCheck) {
    mainWindow?.webContents.send('update-status', { status: 'error', message: err.message || 'Unknown error' });
  }
});

autoUpdater.on('download-progress', (progressObj) => {
  mainWindow?.webContents.send('update-status', { status: 'downloading', percent: Math.round(progressObj.percent) });
});

autoUpdater.on('update-downloaded', () => {
  mainWindow?.webContents.send('update-status', { status: 'downloaded' });
});

ipcMain.on('check-for-updates-manual', () => {
  isManualCheck = true;
  autoUpdater.checkForUpdates().then((result) => {
    // If check succeeds and the remote version matches current app version, force send 'not-available'
    // to prevent UI from getting stuck if electron-updater caches and skips emitting the event.
    if (result && result.updateInfo) {
      const currentVersion = app.getVersion();
      if (result.updateInfo.version === currentVersion) {
        mainWindow?.webContents.send('update-status', { status: 'not-available' });
      }
    } else {
      // Fallback if result is empty
      mainWindow?.webContents.send('update-status', { status: 'not-available' });
    }
  }).catch(err => {
    mainWindow?.webContents.send('update-status', { status: 'error', message: err.message || 'Unknown error' });
  });
});

ipcMain.on('quit-and-install', () => {
  autoUpdater.quitAndInstall(true, true);
});
}

