/**
 * Minimal, sandbox-safe bridge for the startup splash window.
 * Exposes only window controls — no Node, no filesystem, no app internals.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("splashAPI", {
  minimize: () => ipcRenderer.send("splash:minimize"),
  quit: () => ipcRenderer.send("splash:quit"),
});
