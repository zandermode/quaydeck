const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('center', {
  call: (k, p) => ipcRenderer.invoke('center', k, p),
  listen: (cb) => {
    const fn = () => cb()
    ipcRenderer.on('update', fn)
    return () => ipcRenderer.removeListener('update', fn)
  },
})
