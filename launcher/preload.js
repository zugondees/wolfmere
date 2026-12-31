const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('launcher', {
  info: () => ipcRenderer.invoke('info'), onState: (f) => ipcRenderer.on('state', (e, s) => f(s)),
  play: () => ipcRenderer.send('play'), again: () => ipcRenderer.send('again'), mode: (m) => ipcRenderer.send('mode', m), small: () => ipcRenderer.send('small'), quit: () => ipcRenderer.send('quit'),
});
