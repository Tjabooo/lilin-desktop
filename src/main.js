'use strict';
// Lilin for Windows and Linux: a Lilin server in a window of its own. Chromium inside plays more files as they are than
// most browsers do (HEVC through the system's decoder, AV1 and VP9 where the computer decodes them), so the server
// makes fewer live streams. The app asks for the server's address once and remembers it.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, session, shell } = require('electron');
const path = require('node:path');
const { Store } = require('./store');
const { PROTOCOL, normalizeServer, parseDeepLink, deepLinkIn, sameOrigin, appUserAgent, LINUX_DECODE_FEATURES, openableExternally } = require('./lib');

const ICON = path.join(__dirname, 'icon.png');
const SETUP = path.join(__dirname, 'setup.html');
// CI (LILIN_SMOKE_TEST=1): a throwaway profile, so the run starts on the setup page; see smokeTest below.
if (process.env.LILIN_SMOKE_TEST) app.setPath('userData', path.join(require('node:os').tmpdir(), `lilin-smoke-${process.pid}`));
const store = new Store(path.join(app.getPath('userData'), 'settings.json'), { hardwareDecoding: true });

// ---- before Electron is ready: decoding, the user agent, one window per user ----
const features = ['PlatformHEVCDecoderSupport'];
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto'); // native Wayland where there is one
  if (store.get('hardwareDecoding') !== false) {
    features.push(...LINUX_DECODE_FEATURES);
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
  }
}
app.commandLine.appendSwitch('enable-features', [...new Set(features)].join(','));
app.userAgentFallback = appUserAgent(app.userAgentFallback, app.getVersion());

// One window: opening Lilin again (or a lilin:// link) brings the running one forward.
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
app.on('second-instance', (_e, argv) => {
  showWindow();
  const link = deepLinkIn(argv);
  if (link) handleDeepLink(link);
});

// lilin:// links (Lilin's download button: "Open in the app"). The Windows installer registers it too; on Linux the
// launcher the app writes does (linux-integration.js).
if (primary && process.platform === 'win32') {
  if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  else app.setAsDefaultProtocolClient(PROTOCOL);
}

let win = null;
let lastError = null; // what the "can't reach" page says

const server = () => store.get('server') || null;

function createWindow() {
  const saved = store.get('window') || {};
  win = new BrowserWindow({
    width: saved.width || 1280, height: saved.height || 800, x: saved.x, y: saved.y,
    minWidth: 400, minHeight: 360,
    title: 'Lilin', icon: ICON, backgroundColor: '#140A14', show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  if (saved.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => {
    const b = win.getNormalBounds();
    store.set('window', { ...b, maximized: win.isMaximized() });
  });
  win.on('closed', () => { win = null; });
  guard(win.webContents);
  win.webContents.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
    // -3: aborted (a new navigation replaced it). Anything else on the main frame: the "can't reach" page.
    if (!isMainFrame || code === -3 || !server() || !sameOrigin(url, server())) return;
    lastError = description || `Error ${code}`;
    win.loadFile(SETUP, { query: { mode: 'offline' } });
  });
  open();
}

function open() {
  if (!win) return;
  if (server()) win.loadURL(server());
  else win.loadFile(SETUP, { query: { mode: 'setup' } });
}

function showWindow() {
  if (!win) { if (app.isReady()) createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// Links: Lilin's own pages stay in the app; other sites open in the default browser. A sign-in that goes through
// another site (Cloudflare Access, single sign-on) is followed by redirects, which stay in the app.
function guard(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    if (server() && sameOrigin(url, server())) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#140A14', icon: ICON } };
    }
    if (openableExternally(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:')) return;
    const here = contents.getURL();
    if (!server() || sameOrigin(url, server())) return;
    // Leaving Lilin from one of its pages: a link to somewhere else.
    if (sameOrigin(here, server()) || here.startsWith('file:')) {
      e.preventDefault();
      if (openableExternally(url)) shell.openExternal(url);
    }
  });
  contents.on('did-create-window', (child) => guard(child.webContents));
}

// Only Lilin's pages may ask for anything, and only for what a media site uses.
const ALLOWED = new Set(['fullscreen', 'notifications', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'idle-detection']);
function permissions() {
  const ok = (perm, url) => ALLOWED.has(perm) && Boolean(server()) && sameOrigin(url, server());
  session.defaultSession.setPermissionRequestHandler((wc, perm, done, details) => done(ok(perm, details?.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ok(perm, origin || wc?.getURL() || ''));
}

// ---- the setup page ----
async function reachable(origin) {
  try {
    // Any answer counts: Lilin says 401 until you sign in, a Cloudflare Access gate redirects.
    const res = await net.fetch(`${origin}/api/status`, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err?.cause?.code || err?.message || 'unreachable' };
  }
}

ipcMain.handle('setup:state', () => ({ server: server(), error: lastError, version: app.getVersion() }));
ipcMain.handle('setup:connect', async (_e, address) => {
  const origin = normalizeServer(address);
  if (!origin) return { ok: false, reason: 'invalid' };
  const check = await reachable(origin);
  if (!check.ok) return { ok: false, reason: 'unreachable', error: check.error, origin };
  store.set('server', origin);
  lastError = null;
  open();
  return { ok: true, origin };
});
ipcMain.handle('setup:retry', () => { lastError = null; open(); return true; });

function changeServer() {
  showWindow();
  win?.loadFile(SETUP, { query: { mode: 'setup', change: '1' } });
}

async function handleDeepLink(link) {
  const origin = parseDeepLink(link);
  if (!origin) return;
  showWindow();
  if (server() === origin) { if (!sameOrigin(win.webContents.getURL(), origin)) open(); return; }
  if (server()) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['Switch', 'Cancel'], defaultId: 0, cancelId: 1,
      message: `Switch Lilin to ${new URL(origin).host}?`,
      detail: `The app is connected to ${new URL(server()).host}. You can switch back any time with Lilin → Change server.`,
    });
    if (response !== 0) return;
  }
  store.set('server', origin);
  lastError = null;
  open();
}

// ---- menu (Alt shows it) ----
function menu() {
  const linux = process.platform === 'linux';
  const template = [
    { label: 'Lilin', submenu: [
      { label: 'Change server…', click: changeServer },
      { type: 'separator' },
      { label: 'Check for updates', enabled: app.isPackaged, click: () => checkForUpdates(true) },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Back', accelerator: 'Alt+Left', click: () => win?.webContents.navigationHistory.goBack() },
      { label: 'Forward', accelerator: 'Alt+Right', click: () => win?.webContents.navigationHistory.goForward() },
      { type: 'separator' },
      { role: 'reload' }, { role: 'forceReload' },
      { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      ...(linux ? [{ type: 'separator' }, {
        label: 'Hardware video decoding', type: 'checkbox', checked: store.get('hardwareDecoding') !== false,
        click: async (item) => {
          store.set('hardwareDecoding', item.checked);
          const { response } = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
            message: `Hardware video decoding ${item.checked ? 'on' : 'off'}`, detail: 'This takes effect when Lilin restarts.' });
          if (response === 0) { app.relaunch(); app.exit(0); }
        },
      }] : []),
      { type: 'separator' },
      { role: 'toggleDevTools' },
    ] },
    { role: 'help', submenu: [
      { label: 'Video playback details (chrome://gpu)', click: () => { const w = new BrowserWindow({ width: 900, height: 800, autoHideMenuBar: true, icon: ICON }); w.loadURL('chrome://gpu'); } },
      { label: 'About Lilin for desktop', click: () => shell.openExternal('https://github.com/Tjabooo/lilin-desktop') },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- updates (GitHub releases, packaged builds only) ----
let updater = null;
function checkForUpdates(manual = false) {
  if (!app.isPackaged) return;
  try {
    updater ??= require('electron-updater').autoUpdater;
    if (manual) {
      updater.checkForUpdates().then((r) => {
        const newer = r?.updateInfo?.version && r.updateInfo.version !== app.getVersion();
        dialog.showMessageBox(win, { type: 'info', message: newer ? `Lilin ${r.updateInfo.version} is downloading` : 'Lilin is up to date',
          detail: newer ? 'It installs the next time you close the app.' : `You have version ${app.getVersion()}.` });
      }, (err) => dialog.showMessageBox(win, { type: 'warning', message: 'Couldn’t check for updates', detail: String(err?.message || err) }));
    } else {
      updater.checkForUpdatesAndNotify().catch((err) => console.error('[update]', err?.message || err));
    }
  } catch (err) {
    console.error('[update]', err?.message || err);
  }
}

app.whenReady().then(() => {
  if (!primary) return;
  if (process.platform === 'linux') require('./linux-integration').integrate({ iconFile: ICON });
  permissions();
  menu();
  createWindow();
  const link = deepLinkIn(process.argv);
  if (link) handleDeepLink(link);
  if (process.env.LILIN_SMOKE_TEST) return smokeTest();
  checkForUpdates();
  setInterval(() => checkForUpdates(), 6 * 60 * 60 * 1000).unref();
});

// CI: the app starts, its setup page loads with its bridge, then it quits. Also logs what this Chromium says it plays.
function smokeTest() {
  setTimeout(() => { console.error('[smoke] timed out'); app.exit(2); }, 30000);
  win.webContents.once('did-finish-load', () => setTimeout(async () => {
    const report = await win.webContents.executeJavaScript(`(() => {
      const v = document.createElement('video');
      const can = (t) => v.canPlayType(t) || 'no';
      return {
        setup: Boolean(window.lilinDesktop) && !document.getElementById('setup').hidden,
        userAgent: navigator.userAgent,
        h264: can('video/mp4; codecs="avc1.640028"'), hevc: can('video/mp4; codecs="hvc1.1.6.L93.B0"'),
        av1: can('video/mp4; codecs="av01.0.12M.10"'), vp9: can('video/mp4; codecs="vp09.02.51.10"'),
        aac: can('audio/mp4; codecs="mp4a.40.2"'), ac3: can('audio/mp4; codecs="ac-3"'), eac3: can('audio/mp4; codecs="ec-3"'), opus: can('audio/mp4; codecs="opus"'),
      };
    })()`).catch((err) => ({ setup: false, error: String(err) }));
    console.log('[smoke]', JSON.stringify(report));
    app.exit(report.setup && /LilinDesktop\//.test(report.userAgent) ? 0 : 1);
  }, 1500));
}

app.on('window-all-closed', () => app.quit());
