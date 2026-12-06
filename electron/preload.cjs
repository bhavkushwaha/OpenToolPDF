// Exposes a tiny, safe API to the web UI (see src/platform/index.ts).
const { contextBridge, ipcRenderer } = require('electron');

// Files from "Open with" or a double-click can arrive before the UI has
// subscribed. Listen from the start and hold them until it does.
const openFileListeners = new Set();
const queuedFiles = [];
ipcRenderer.on('open-file', (_e, file) => {
  if (openFileListeners.size) openFileListeners.forEach((cb) => cb(file));
  else queuedFiles.push(file);
});

contextBridge.exposeInMainWorld('openToolDesktop', {
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  pickImages: () => ipcRenderer.invoke('pick-images'),
  readFile: (file) => ipcRenderer.invoke('read-file', file),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  saveFiles: (files) => ipcRenderer.invoke('save-files', files),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  appInfo: () => ipcRenderer.invoke('app-info'),
  checkForUpdates: () => ipcRenderer.invoke('check-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateStatus: (cb) => {
    const handler = (_e, status) => cb(status);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },
  onOpenFile: (cb) => {
    openFileListeners.add(cb);
    queuedFiles.splice(0).forEach((file) => cb(file));
    return () => openFileListeners.delete(cb);
  },
});
