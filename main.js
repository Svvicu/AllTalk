const { app, BrowserWindow, Notification, ipcMain, session, shell } = require('electron');
const path = require('path');

let mainWindow = null;
let menuBarVisible = false;

const ALLOWED_SERVICE_HOSTS = [
  'messenger.com',
  'www.messenger.com',
  'web.whatsapp.com',
  'whatsapp.com',
  'instagram.com',
  'www.instagram.com',
  'discord.com',
  'web.telegram.org',
  'telegram.org',
];

function getCleanChromeUserAgent(currentUA) {
  if (!currentUA) {
    return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
  }
  return currentUA
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*AllTalk\/[^\s]+/gi, '');
}

function configureSession(ses) {
  if (!ses) return;

  const cleanUA = getCleanChromeUserAgent(ses.getUserAgent());
  ses.setUserAgent(cleanUA);

  ses.setPermissionCheckHandler(() => true);
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(true);
  });
}

function isExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return !ALLOWED_SERVICE_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith('.' + host)
    );
  } catch (_) {
    return false;
  }
}

function openExternalSafely(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      shell.openExternal(rawUrl).catch(() => {});
    }
  } catch (_) {}
}

function setAppMenuBarVisible(visible) {
  menuBarVisible = Boolean(visible);
  if (!mainWindow || mainWindow.isDestroyed()) return;

  mainWindow.autoHideMenuBar = !menuBarVisible;
  mainWindow.setMenuBarVisibility(menuBarVisible);
}

function toggleAppMenuBar() {
  setAppMenuBarVisible(!menuBarVisible);
}

function attachCtrlDToggle(contents) {
  if (!contents || contents.isDestroyed()) return;

  contents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      input.control &&
      !input.alt &&
      !input.meta &&
      input.key &&
      input.key.toLowerCase() === 'd'
    ) {
      event.preventDefault();
      toggleAppMenuBar();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#1E1E1E',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true,
      spellcheck: true,
    },
  });

  setAppMenuBarVisible(false);
  attachCtrlDToggle(mainWindow.webContents);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.webviewTag = true;
    webPreferences.preload = path.join(__dirname, 'preload.js');

    const cleanUA = getCleanChromeUserAgent(
      webPreferences.userAgent || mainWindow.webContents.getUserAgent()
    );
    webPreferences.userAgent = cleanUA;
    if (params) {
      params.useragent = cleanUA;
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('show-native-notification', (event, { title, body, serviceId }) => {
  if (!Notification.isSupported()) return;

  const notif = new Notification({
    title: title || 'AllTalk',
    body: body || '',
    silent: false,
  });

  notif.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (serviceId) {
        mainWindow.webContents
          .executeJavaScript(`typeof openChat === 'function' && openChat('${serviceId}')`)
          .catch(() => {});
      }
    }
  });

  notif.show();
});

app.whenReady().then(() => {
  configureSession(session.defaultSession);
  app.on('session-created', (ses) => {
    configureSession(ses);
  });

  app.on('web-contents-created', (event, contents) => {
    if (contents.getType() === 'webview') {
      attachCtrlDToggle(contents);

      contents.setWindowOpenHandler(({ url }) => {
        openExternalSafely(url);
        return { action: 'deny' };
      });

      contents.on('will-navigate', (navEvent, url) => {
        if (isExternalUrl(url)) {
          navEvent.preventDefault();
          openExternalSafely(url);
        }
      });
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});