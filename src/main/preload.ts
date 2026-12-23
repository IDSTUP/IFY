import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('ify', {
  displays: () => ipcRenderer.invoke('displays'),
  onDisplays: (cb: () => void) => { ipcRenderer.on('displays-changed', cb); },
  pickMedia: () => ipcRenderer.invoke('pick-media'),
  allowMedia: (paths: string[]) => ipcRenderer.invoke('allow-media', paths),
  pathOf: (file: File) => webUtils.getPathForFile(file),
  open: () => ipcRenderer.invoke('open'),
  save: (text: string, as: boolean) => ipcRenderer.invoke('save', text, as),
  autosave: (text: string) => ipcRenderer.invoke('autosave', text),
  restore: () => ipcRenderer.invoke('restore'),
  newFile: () => ipcRenderer.invoke('new'),
  onMenu: (cb: (command: string) => void) => { ipcRenderer.on('menu', (_e, c: string) => cb(c)); },
});
