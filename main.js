const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let menuBarVisible = false;
let appTray = null;
let trayEnabled = true;
let startMinimized = false;
let isQuitting = false;

const SETTINGS_FILE = path.join(app.getPath('userData'), 'alltalk-settings.json');

function readPersistedSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch (_) {
    return {};
  }
}

function writePersistedSettings(settings) {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings), 'utf8');
  } catch (error) {
    console.error('Nie udało się zapisać ustawień AllTalk:', error);
  }
}

const initialSettings = readPersistedSettings();
trayEnabled = initialSettings.tray !== false;
startMinimized = initialSettings.startMinimized === true;
if (initialSettings.gpu === false) {
  app.disableHardwareAcceleration();
}

const APP_AUMID = 'com.svvicu.alltalk';
app.setAppUserModelId(APP_AUMID);

function ensureNotificationShortcut() {
  if (process.platform !== 'win32') return;

  try {
    const shortcutPath = path.join(
      app.getPath('appData'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'AllTalk.lnk'
    );

    shell.writeShortcutLink(shortcutPath, 'create', {
      target: app.isPackaged ? process.execPath : process.execPath,
      cwd: app.isPackaged ? path.dirname(process.execPath) : __dirname,
      args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
      description: 'AllTalk',
      icon: path.join(__dirname, 'images', 'Alltalk_icon.ico'),
      iconIndex: 0,
      appUserModelId: APP_AUMID,
    });
  } catch (error) {
    console.error('Nie udało się utworzyć skrótu powiadomień AllTalk:', error);
  }
}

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

  const isPasskeyPermission = (permission) =>
    /passkey|webauthn|publickey|security[- ]?key|credential/i.test(String(permission || ''));

  ses.setPermissionCheckHandler(
    (webContents, permission) => !isPasskeyPermission(permission)
  );
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(!isPasskeyPermission(permission));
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

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
}

function createAppTray() {
  if (appTray || !trayEnabled) return;

  appTray = new Tray(path.join(__dirname, 'images', 'Alltalk_icon.png'));
  appTray.setToolTip('AllTalk');
  appTray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Pokaż AllTalk', click: showMainWindow },
      {
        label: 'Zakończ',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ])
  );
  appTray.on('double-click', showMainWindow);
}

function destroyAppTray() {
  if (!appTray) return;
  appTray.destroy();
  appTray = null;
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
    if (!startMinimized) mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && trayEnabled) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('set-app-settings', (event, settings) => {
  if (!settings || typeof settings !== 'object') return;

  writePersistedSettings(settings);
  trayEnabled = settings.tray !== false;
  startMinimized = settings.startMinimized === true;

  if (process.platform === 'win32') {
    app.setLoginItemSettings({
      openAtLogin: settings.autostart === true,
      path: app.isPackaged ? process.execPath : process.execPath,
      args: app.isPackaged ? [] : [app.getAppPath()],
    });
  }

  if (trayEnabled) createAppTray();
  else destroyAppTray();
});

ipcMain.on('show-native-notification', (event, { title, body, serviceId }) => {
  if (!Notification.isSupported()) return;

  const notif = new Notification({
    title: title || 'AllTalk',
    body: body || '',
    icon: path.join(__dirname, 'images', 'Alltalk_icon.png'),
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

ipcMain.on('test-native-notification', (event) => {
  if (!Notification.isSupported()) {
    event.reply('test-native-notification-result', false, 'Notification.isSupported() = false');
    return;
  }

  const notif = new Notification({
    title: 'AllTalk',
    body: 'Testowe powiadomienie systemowe Windows',
    icon: path.join(__dirname, 'images', 'Alltalk_icon.png'),
    silent: false,
  });

  notif.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  let replied = false;
  notif.on('show', () => {
    if (!replied) {
      replied = true;
      event.reply('test-native-notification-result', true, 'Powiadomienie zostało przekazane do Windows');
    }
  });
  notif.on('failed', (_notificationEvent, error) => {
    if (!replied) {
      replied = true;
      event.reply(
        'test-native-notification-result',
        false,
        `Windows odrzuciło powiadomienie: ${error || 'brak szczegółów'}`
      );
    }
  });

  notif.show();
});

app.whenReady().then(() => {
  ensureNotificationShortcut();
  configureSession(session.defaultSession);
  if (trayEnabled) createAppTray();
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

app.on('before-quit', () => {
  isQuitting = true;
});