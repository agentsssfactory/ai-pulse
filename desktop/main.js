// AI Pulse for Windows: a desktop window around the AI Pulse site.
// Links to other sites (articles, WhatsApp, LinkedIn, email) open in the default browser / mail app.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

const HOME = 'https://agentsssfactory.github.io/ai-pulse/';
const isOurs = (url) => url.startsWith(HOME) && !/\.(apk|exe)(\?|$)/i.test(url);

function openOutside(url) {
  if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 880,
    minWidth: 380,
    minHeight: 520,
    title: 'AI Pulse',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#0d0f14',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} AIPulseApp/1.0`);

  // new windows (target=_blank, window.open) -> default browser
  win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  // in-page navigation away from AI Pulse -> default browser
  win.webContents.on('will-navigate', (e, url) => {
    if (!isOurs(url)) { e.preventDefault(); openOutside(url); }
  });
  // F5 / Ctrl+R reload, Ctrl+= / Ctrl+- zoom, F12 tools stay available without a visible menu
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const k = input.key.toLowerCase();
    if (k === 'f5' || (input.control && k === 'r')) { win.webContents.reload(); e.preventDefault(); }
  });

  win.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
    ]));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
