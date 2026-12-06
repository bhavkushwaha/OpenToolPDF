// Automatic updates for the installed Windows app.
//
// Each GitHub Release carries the installer plus a `latest.yml` file. The
// installed app checks that file on start-up and every few hours, downloads a
// newer version in the background and installs it on the next restart (or
// right away when the user clicks "Restart now").
const { app, ipcMain } = require('electron');

const SIX_HOURS = 6 * 60 * 60 * 1000;

function setupUpdates(getWindow) {
  const send = (status) => {
    const w = getWindow();
    if (w && !w.isDestroyed()) w.webContents.send('update-status', status);
  };

  ipcMain.handle('app-info', () => ({ version: app.getVersion(), canUpdate: app.isPackaged }));

  // Running from source (npm run desktop): nothing to update.
  if (!app.isPackaged) {
    ipcMain.handle('check-updates', () => send({ state: 'unsupported' }));
    ipcMain.handle('install-update', () => {});
    return;
  }

  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => send({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => send({ state: 'latest', version: app.getVersion() }));
  autoUpdater.on('download-progress', (p) => send({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => send({ state: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => {
    const message = String(err?.message || err).split('\n')[0];
    // Before the first GitHub Release exists there is nothing newer to find.
    if (/no published versions/i.test(message)) return send({ state: 'latest', version: app.getVersion() });
    send({ state: 'error', message });
  });

  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  ipcMain.handle('check-updates', check);
  // Install silently (no installer window) and start the app again afterwards.
  ipcMain.handle('install-update', () => autoUpdater.quitAndInstall(true, true));

  setTimeout(check, 5_000);
  setInterval(check, SIX_HOURS);
}

module.exports = { setupUpdates };
