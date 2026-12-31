const { contextBridge, ipcRenderer } = require('electron');
const a = process.argv.find((q) => q.startsWith('--wolfmere-mode='));
contextBridge.exposeInMainWorld('wolfmereApp', { mode: a ? a.split('=')[1] : 'win', setMode: (m) => ipcRenderer.send('game-mode', m), quit: () => {} });
