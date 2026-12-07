// Updates for the installed desktop app.
//
// Windows and the Linux AppImage update themselves: each GitHub Release
// carries the installer plus `latest.yml` / `latest-linux.yml`. The app checks
// on start-up and every few hours, downloads a newer version in the
// background and installs it on the next restart (or right away when the user
// clicks "Restart now").
//
// macOS (not code signed, so it can't replace itself) and the Linux .deb
// (installed by the system package manager) only look for a newer release and
// offer to open its download page.
const { app, ipcMain, net, shell } = require('electron');

const SIX_HOURS = 6 * 60 * 60 * 1000;
const REPO = 'bhavkushwaha/OpenToolPDF';
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;

const selfUpdating = process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE);

/** 1.2.10 > 1.2.9 */
function newer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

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

  if (!selfUpdating) return setupNotifyOnly(send);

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

/** macOS and .deb: tell the user about a new release and link to it. */
function setupNotifyOnly(send) {
  let page = RELEASES_PAGE;
  const check = async () => {
    send({ state: 'checking' });
    try {
      const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const release = await res.json();
      const version = String(release.tag_name || '').replace(/^v/, '');
      if (release.html_url) page = release.html_url;
      if (version && newer(version, app.getVersion())) send({ state: 'available', version });
      else send({ state: 'latest', version: app.getVersion() });
    } catch (err) {
      send({ state: 'error', message: String(err?.message || err) });
    }
  };
  ipcMain.handle('check-updates', check);
  // "Download" opens the release page in the browser.
  ipcMain.handle('install-update', () => shell.openExternal(page));
  setTimeout(check, 5_000);
  setInterval(check, SIX_HOURS);
}

module.exports = { setupUpdates };
