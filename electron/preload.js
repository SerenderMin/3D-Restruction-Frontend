/**
 * electron/preload.js — 渲染进程安全桥（contextIsolation 开启）
 * 只暴露白名单能力，不向页面注入 Node。
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  /** 同步读磁盘配置（仅启动时调用一次） */
  getPrefsSync: () => ipcRenderer.sendSync('prefs:get'),
  /** 异步写磁盘配置 */
  setPrefs: (patch) => ipcRenderer.invoke('prefs:set', patch),
  /** 后端发现（主进程侧无 CORS 限制） */
  scanBackend: (candidates) => ipcRenderer.invoke('backend:scan', candidates),
  /** 应用 / 环境信息 */
  appInfo: () => ipcRenderer.invoke('app:info'),
  /** 打开外链 */
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
});
