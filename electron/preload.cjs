// Exposes a tiny, safe API to the web UI (see src/platform/index.ts).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('openToolDesktop', {
  pickFile: () => ipcRenderer.invoke('pick-file'),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  onOpenFile: (cb) => {
    const handler = (_e, file) => cb(file);
    ipcRenderer.on('open-file', handler);
    return () => ipcRenderer.removeListener('open-file', handler);
  },
});
