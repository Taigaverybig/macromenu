import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
})
