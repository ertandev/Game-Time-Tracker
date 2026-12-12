const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  onConfig: (cb) => ipcRenderer.on('overlay-config', (_, cfg) => cb(cfg)),
  onState: (cb) => ipcRenderer.on('overlay-state', (_, st) => cb(st)),
  onEditMode: (cb) => ipcRenderer.on('overlay-edit-mode', (_, enabled) => cb(enabled)),
  reportSize: (width, height) => ipcRenderer.send('overlay-resize', { width, height }),
  dragStart: () => ipcRenderer.send('overlay-drag-start'),
  dragMove: () => ipcRenderer.send('overlay-drag-move'),
  dragEnd: () => ipcRenderer.send('overlay-drag-end'),
  finishEditMode: () => ipcRenderer.send('overlay-finish-edit')
});
