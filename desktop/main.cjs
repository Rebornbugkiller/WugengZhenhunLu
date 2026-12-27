const { app, BrowserWindow, Menu, dialog, net, protocol, screen, session } = require('electron');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { assetPath, headersFor } = require('./protocol.cjs');

const productName = '五更镇魂录';
const address = 'wugeng://game/index.html';
app.setName(productName);
if (process.platform === 'win32') app.setAppUserModelId('game.wugeng.zhenhunlu');

// Both the origin and the profile are independent of the install directory,
// localised product name and build version. Tests select an isolated profile.
const override = app.commandLine.getSwitchValue('user-data-dir');
// Automated desktop checks use a fresh profile and never put a window over the player's session.
const backgroundCheck = app.commandLine.hasSwitch('background-check') && path.isAbsolute(override)
  && app.commandLine.getSwitchValue('remote-debugging-port') === '0' && app.commandLine.hasSwitch('mute-audio');
if (backgroundCheck && process.platform === 'darwin') app.dock.hide();
function reportCheck(event, detail = '') {
  if (backgroundCheck) console.error('[desktop-check]', Date.now(), event, detail);
}
const profile = path.isAbsolute(override) ? override : path.join(app.getPath('appData'), 'WugengZhenhunLu');
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.enableSandbox();
protocol.registerSchemesAsPrivileged([{
  scheme: 'wugeng',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}]);

let win;
function toggleFullscreen() {
  if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
}

function createWindow() {
  const { width: availableW, height: availableH } = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.floor(Math.min(1600, availableW * .94, (availableH - 40) * 16 / 9));
  win = new BrowserWindow({
    title: productName,
    backgroundColor: '#0b1014',
    width,
    height: Math.round(width * 9 / 16),
    minWidth: Math.min(960, width),
    minHeight: Math.min(540, Math.round(width * 9 / 16)),
    useContentSize: true,
    show: false,
    webPreferences: {
      backgroundThrottling: !backgroundCheck,
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => {
    if (backgroundCheck) { reportCheck('ready', win.isVisible() ? 'visible' : 'hidden'); return; }
    if (app.commandLine.hasSwitch('start-minimized')) win.showInactive();
    else win.show();
  });
  win.on('closed', () => { reportCheck('window-closed'); win = null; });
  if (backgroundCheck) {
    win.on('unresponsive', () => reportCheck('unresponsive'));
    win.on('responsive', () => reportCheck('responsive'));
    win.on('show', () => reportCheck('window-shown'));
  }
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      event.preventDefault();
      if (input.type === 'keyDown' && !input.isAutoRepeat) toggleFullscreen();
    }
  });
  contents.on('render-process-gone', (_event, details) => {
    reportCheck('render-process-gone', details.reason + ' ' + details.exitCode);
    if (details.reason === 'clean-exit') return;
    if (!backgroundCheck) dialog.showErrorBox(productName, '画面进程异常结束，请重新启动游戏。已保存的局外进度会保留。');
    app.quit();
  });
  win.loadURL(address).catch(error => {
    reportCheck('load-failed', error.message);
    if (!backgroundCheck) dialog.showErrorBox(productName, '无法加载本地游戏资源，请检查安装是否完整。\n' + error.message);
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    const assets = path.join(app.getAppPath(), 'dist');
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', event => event.preventDefault());
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (_details, reply) => reply({ cancel: true }));
    protocol.handle('wugeng', async request => {
      const file = assetPath(assets, request.url);
      if (!file || request.method !== 'GET') return new Response(null, { status: 404 });
      try {
        const range = request.headers.get('range');
        const reply = await net.fetch(pathToFileURL(file).href, { headers: range ? { Range: range } : {} });
        return new Response(reply.body, { status: reply.status, headers: headersFor(file, reply.headers) });
      } catch {
        return new Response(null, { status: 404 });
      }
    });
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([
      { label: productName, submenu: [
        { role: 'about', label: '关于' + productName },
        { role: 'hide', label: '隐藏' + productName },
        { type: 'separator' },
        { role: 'quit', label: '退出' + productName },
      ] },
      { label: '窗口', submenu: [
        { role: 'minimize', label: '最小化' },
        { label: '切换全屏', accelerator: 'Ctrl+Command+F', click: toggleFullscreen },
        { role: 'close', label: '关闭窗口' },
      ] },
    ]) : null);
    createWindow();
  });
  app.on('before-quit', () => {
    reportCheck('before-quit');
    if (app.isReady()) session.defaultSession.flushStorageData();
  });
  app.on('window-all-closed', () => app.quit());
}
