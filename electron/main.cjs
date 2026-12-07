// OpenToolPDF desktop shell (Electron). The UI is the same web build that
// runs in the browser; this file only adds native file dialogs, OS "Open
// with" support and a frameless-feeling window.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const { registerScheme, serveBundle } = require('./bundle.cjs');
const { setupUpdates } = require('./updater.cjs');

registerScheme();

const isPdf = (p) => typeof p === 'string' && /\.pdf$/i.test(p);
// PDF paths from a command line, resolved against the folder it ran in.
const pdfArgs = (argv, cwd) =>
  argv.slice(1).filter((a) => isPdf(a) && !a.startsWith('-')).map((a) => path.resolve(cwd || process.cwd(), a));
let win = null;
let pending = []; // files to open once the page has loaded
let pageLoaded = false;

async function readPdf(file) {
  const data = await fs.readFile(file);
  return { name: path.basename(file), data: new Uint8Array(data), path: file };
}

async function sendFile(file) {
  if (!win || !pageLoaded) return void pending.push(file);
  try {
    win.webContents.send('open-file', await readPdf(file));
  } catch (e) {
    dialog.showErrorBox('OpenToolPDF', `Could not open ${file}\n${e.message}`);
  }
}

// macOS always shows a menu bar. Keep the standard app, edit and window menus
// (Cmd+Q, copy and paste, minimise) and leave everything else, Cmd+W and
// Cmd+O included, to the app's own shortcuts. Windows and Linux have no menu.
function macMenu() {
  if (process.platform !== 'darwin') return;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'front' }] },
    ]),
  );
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    minHeight: 480,
    title: 'OpenToolPDF',
    icon: path.join(__dirname, '..', 'dist', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1014' : '#f5f3f0',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadURL('app://bundle/index.html');

  win.webContents.on('did-start-loading', () => (pageLoaded = false));
  win.webContents.on('did-finish-load', () => {
    pageLoaded = true;
    const files = pending;
    pending = [];
    files.forEach(sendFile);
  });

  // Links inside PDFs open in the default browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault();
      if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    }
  });
  // The page asks to stay open when it has unsaved annotations.
  win.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Close without saving', 'Keep editing'],
      defaultId: 1,
      cancelId: 1,
      title: 'Unsaved annotations',
      message: 'Some documents have annotations that are not saved yet.',
      detail: 'Use "Save a copy" to keep them.',
    });
    if (choice === 0) e.preventDefault();
  });
  win.on('closed', () => {
    win = null;
    pageLoaded = false;
  });
}

ipcMain.handle('pick-files', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Open PDF',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
  });
  if (r.canceled) return [];
  return Promise.all(r.filePaths.map(readPdf));
});

// Pictures to turn into a PDF ("Images to PDF").
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
ipcMain.handle('pick-images', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose pictures',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Pictures', extensions: IMAGE_EXTS }],
  });
  if (r.canceled) return [];
  return Promise.all(
    r.filePaths
      .filter((f) => IMAGE_EXTS.includes(path.extname(f).slice(1).toLowerCase()))
      .map(async (f) => ({ name: path.basename(f), data: new Uint8Array(await fs.readFile(f)) })),
  );
});

// What a saved file may be: a PDF, or a page exported as a picture.
const SAVE_TYPES = {
  pdf: { name: 'PDF documents', extensions: ['pdf'] },
  png: { name: 'PNG pictures', extensions: ['png'] },
  jpg: { name: 'JPEG pictures', extensions: ['jpg', 'jpeg'] },
};
function saveType(name) {
  const ext = path.extname(String(name)).slice(1).toLowerCase();
  return ext === 'jpeg' ? 'jpg' : SAVE_TYPES[ext] ? ext : 'pdf';
}

// Reopen a file from the recent list. Only PDF files are read.
ipcMain.handle('read-file', async (_e, file) => {
  if (!isPdf(file) || !path.isAbsolute(file)) throw new Error('Not a PDF file');
  return readPdf(file);
});

ipcMain.handle('save-file', async (_e, name, data) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Save a copy',
    defaultPath: name,
    filters: [SAVE_TYPES[saveType(name)]],
  });
  if (r.canceled || !r.filePath) return false;
  await fs.writeFile(r.filePath, Buffer.from(data));
  return true;
});

// Save several files at once (split, extract): pick a folder, never overwrite.
ipcMain.handle('save-files', async (_e, files) => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder for the files', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  for (const f of files) {
    const ext = saveType(f.name);
    const base = path.basename(String(f.name)).replace(/\.(pdf|png|jpe?g)$/i, '');
    let target = path.join(r.filePaths[0], `${base}.${ext}`);
    for (let n = 2; await fs.access(target).then(() => true, () => false); n++) target = path.join(r.filePaths[0], `${base} (${n}).${ext}`);
    await fs.writeFile(target, Buffer.from(f.data));
  }
  shell.openPath(r.filePaths[0]);
  return true;
});

ipcMain.handle('toggle-fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));

// Single instance: a second "Open with" hands its file to the running window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv, workingDirectory) => {
    pdfArgs(argv, workingDirectory).forEach(sendFile);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('open-file', (e, file) => {
    // macOS
    e.preventDefault();
    sendFile(file);
  });
  app.whenReady().then(() => {
    serveBundle();
    macMenu();
    pending.push(...pdfArgs(process.argv));
    createWindow();
    setupUpdates(() => win);
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
}
