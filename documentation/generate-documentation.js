const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const screenshotDir = path.join(__dirname, 'screenshots');
const outputPdf = path.join(projectRoot, 'Dokumentacja_AllTalk_PAWM.pdf');

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function captureState(window, fileName, setup) {
  await window.webContents.executeJavaScript(setup);
  await wait(350);
  const image = await window.capturePage();
  fs.writeFileSync(path.join(screenshotDir, fileName), image.toPNG());
}

app.whenReady().then(async () => {
  fs.mkdirSync(screenshotDir, { recursive: true });

  const appWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webviewTag: true,
    },
  });

  await appWindow.loadFile(path.join(projectRoot, 'index.html'));
  await wait(1200);

  await captureState(appWindow, 'chat.png', 'openChat("messenger")');
  await captureState(appWindow, 'notifications.png', 'openOverlay("notifications-view")');
  await captureState(appWindow, 'settings.png', 'openOverlay("settings-view"); switchSettingsTab("tab-general", document.querySelector(".settings-nav-btn"));');
  await captureState(appWindow, 'empty.png', 'showEmptyState()');

  appWindow.close();

  const pdfWindow = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: false },
  });

  await pdfWindow.loadFile(path.join(__dirname, 'documentation.html'));
  await wait(500);

  const pdf = await pdfWindow.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A4',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });

  fs.writeFileSync(outputPdf, pdf);
  console.log(`Dokumentacja PDF: ${outputPdf}`);

  pdfWindow.close();
  app.quit();
});
