const { contextBridge, ipcRenderer, webFrame } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke("app:version"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-updates"),
  getUpdateStatus: () => ipcRenderer.invoke("app:update-status"),
  installUpdate: () => ipcRenderer.invoke("app:install-update"),
  /**
   * Subscribe to live update status ({ state, currentVersion, version, percent, ... }).
   * Returns an unsubscribe function.
   */
  onUpdateStatus: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("app:update-status", listener);
    return () => ipcRenderer.removeListener("app:update-status", listener);
  },
  getLicenseStatus: () => ipcRenderer.invoke("license:status"),
  activateLicense: (key) => ipcRenderer.invoke("license:activate", key),
  getBackendStatus: () => ipcRenderer.invoke("backend:status"),
  restartBackend: () => ipcRenderer.invoke("backend:restart"),
  quitApp: () => ipcRenderer.send("app:quit"),
  /**
   * Subscribe to clicks in the menu bar. The page's menu items are only available while something is subscribed.
   * Returns an unsubscribe function.
   */
  onMenuCommand: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, command) => callback(command);
    ipcRenderer.on("app:menu-command", listener);
    ipcRenderer.send("app:menu-listening", true);
    return () => {
      ipcRenderer.removeListener("app:menu-command", listener);
      ipcRenderer.send("app:menu-listening", false);
    };
  },
  setZoomFactor: (factor) => webFrame.setZoomFactor(factor),
  getZoomFactor: () => webFrame.getZoomFactor(),
});
