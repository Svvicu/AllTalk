const { app, BrowserWindow, session, shell } = require('electron');

// Globalny User-Agent (działa od razu dla wszystkich partycji persist:* na Windowsie i Linuxie)
const USER_AGENT = process.platform === 'linux'
  ? 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36'
  : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';

app.userAgentFallback = USER_AGENT;

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'AllTalk',
    backgroundColor: '#1E1E1E',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true
    }
  });

  // Wymuszenie User-Agenta i uprawnień dla domyślnej sesji
  session.defaultSession.setUserAgent(USER_AGENT);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'notifications');
  });

  // Wymuszenie User-Agenta dla izolowanych partycji webview (persist:whatsapp itd.)
  app.on('session-created', (sess) => {
    sess.setUserAgent(USER_AGENT);
    sess.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(permission === 'media' || permission === 'notifications');
    });
  });

  // Otwieranie zewnętrznych linków z czatów w domyślnej przeglądarce systemowej
  win.webContents.on('did-attach-webview', (event, webContents) => {
    webContents.setUserAgent(USER_AGENT);
    webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });
  });

  win.loadFile('index.html');
  win.setMenu(null);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});