// Exposes a tiny, safe API to the web UI (see src/platform/index.ts).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('openToolDesktop', {
  pickFile: () => ipcRenderer.invoke('pick-file'),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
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
    const handler = (_e, file) => cb(file);
    ipcRenderer.on('open-file', handler);
    return () => ipcRenderer.removeListener('open-file', handler);
  },
});
