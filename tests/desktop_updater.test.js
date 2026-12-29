const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");
const test = require("node:test");

/** Loads src/updater.js with a stand-in for Electron and electron-updater. */
function load() {
  const autoUpdater = Object.assign(new EventEmitter(), {
    installs: 0,
    checkForUpdates: async () => ({}),
    quitAndInstall() { this.installs += 1; },
  });
  const app = Object.assign(new EventEmitter(), { isPackaged: true, getVersion: () => "2.3.14" });
  const sent = [];
  const win = {
    isDestroyed: () => false,
    setProgressBar() {},
    webContents: { on() {}, send: (_channel, status) => sent.push(status) },
  };
  const original = Module._load;
  Module._load = function (name, ...rest) {
    if (name === "electron") return { app };
    if (name === "electron-updater") return { autoUpdater };
    return original.call(this, name, ...rest);
  };
  try {
    delete require.cache[require.resolve("../src/updater")];
    const updater = require("../src/updater");
    return { updater, autoUpdater, sent, win };
  } finally {
    Module._load = original;
  }
}

test("An update is installed only when the user asks for it", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  t.mock.method(console, "log", () => {});
  const { updater, autoUpdater, sent, win } = load();
  assert.equal(autoUpdater.autoInstallOnAppQuit, false);

  updater.setupAutoUpdater(() => win);
  autoUpdater.emit("update-available", { version: "2.3.15" });
  assert.equal(updater.installUpdateNow(), false, "nothing to install before the download is complete");

  autoUpdater.emit("update-downloaded", { version: "2.3.15" });
  assert.deepEqual(sent.at(-1), { state: "ready", currentVersion: "2.3.14", version: "2.3.15" });

  // The next periodic check, or a lost connection, keeps the download usable
  autoUpdater.emit("checking-for-update");
  autoUpdater.emit("update-available", { version: "2.3.15" });
  autoUpdater.emit("error", new Error("offline"));
  assert.equal(updater.getUpdateStatus().state, "ready");
  assert.equal(autoUpdater.installs, 0);

  assert.equal(updater.installUpdateNow(), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(autoUpdater.installs, 1);

  // An even newer release replaces it
  autoUpdater.emit("update-available", { version: "2.3.16" });
  assert.equal(updater.getUpdateStatus().version, "2.3.16");
  assert.equal(updater.installUpdateNow(), false);
});
