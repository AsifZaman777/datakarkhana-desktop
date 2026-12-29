/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Application auto-update lifecycle management via electron-updater.
 *   - Checks GitHub releases on startup, every 30 minutes, and whenever the
 *     window regains focus (throttled), so new releases are picked up quickly.
 *   - Streams a single "app:update-status" event to the renderer so the UI can
 *     show live update state without any page refresh.
 *   - Installs only when the user chooses "Update" in the UI's toast. "Later"
 *     leaves the installed version alone, and the toast is back at the next start.
 *   - Handles manual update checks and "install now" requests from IPC.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Extracted from monolithic main.js into src/.
 *   - 2026-12-22: Easitude rebrand. Faster release detection (30 min + focus),
 *                 unified renderer status channel, idempotent setup.
 * ============================================================================
 */

const { app } = require("electron");
const { autoUpdater } = require("electron-updater");

autoUpdater.autoDownload = true;
// Closing the app must not install what the user put off with "Later"
autoUpdater.autoInstallOnAppQuit = false;

const PERIODIC_CHECK_MS = 30 * 60 * 1000;
const FOCUS_CHECK_THROTTLE_MS = 10 * 60 * 1000;

let initialized = false;
let lastCheckAt = 0;
let checking = false;
let lastStatus = { state: "idle", currentVersion: null };
let downloadedVersion = null;

function safeCheck(reason) {
  if (checking) return;
  checking = true;
  lastCheckAt = Date.now();
  console.log(`[AUTO-UPDATER] Checking for updates (${reason})...`);
  autoUpdater
    .checkForUpdates()
    .catch((err) =>
      console.log(
        `[AUTO-UPDATER] ${reason} check failed (safe to ignore):`,
        err.message,
      ),
    )
    .finally(() => {
      checking = false;
    });
}

/**
 * Sets up background auto-update watchers. Safe to call more than once.
 * @param {() => Electron.BrowserWindow | null} getMainWindow
 */
function setupAutoUpdater(getMainWindow) {
  if (!app.isPackaged) {
    console.log(
      "[AUTO-UPDATER] Development mode detected — auto-updates disabled.",
    );
    return;
  }
  if (initialized) return;
  initialized = true;

  const currentVersion = app.getVersion();
  lastStatus = { state: "idle", currentVersion };
  console.log(
    `[AUTO-UPDATER] Update watcher started for Orchastic v${currentVersion}`,
  );

  const win = () => {
    const w = getMainWindow ? getMainWindow() : null;
    return w && !w.isDestroyed() ? w : null;
  };
  const emit = (state, extra = {}) => {
    // A later check, or being offline, does not undo a finished download
    if (downloadedVersion && state !== "ready") return;
    lastStatus = { state, currentVersion, ...extra };
    const w = win();
    if (w) w.webContents.send("app:update-status", lastStatus);
  };

  setTimeout(() => safeCheck("startup"), 4000);
  setInterval(() => safeCheck("periodic"), PERIODIC_CHECK_MS);

  // Check again when the user comes back to the app (throttled).
  app.on("browser-window-focus", () => {
    if (Date.now() - lastCheckAt > FOCUS_CHECK_THROTTLE_MS) safeCheck("focus");
  });

  // Re-send the latest status after the renderer reloads/navigates.
  const w = win();
  if (w) {
    w.webContents.on("did-finish-load", () => {
      if (lastStatus.state !== "idle")
        w.webContents.send("app:update-status", lastStatus);
    });
  }

  autoUpdater.on("checking-for-update", () => emit("checking"));

  autoUpdater.on("update-available", (info) => {
    console.log(`[AUTO-UPDATER] New update available: v${info.version}`);
    if (info.version !== downloadedVersion) downloadedVersion = null;
    emit("available", { version: info.version, releaseDate: info.releaseDate });
  });

  autoUpdater.on("update-not-available", () => emit("up-to-date"));

  autoUpdater.on("download-progress", (p) => {
    const percent = Math.round(p.percent || 0);
    const w2 = win();
    if (w2) w2.setProgressBar((p.percent || 0) / 100);
    emit("downloading", {
      version: lastStatus.version,
      percent,
      bytesPerSecond: p.bytesPerSecond,
      transferred: p.transferred,
      total: p.total,
    });
  });

  autoUpdater.on("update-downloaded", (info) => {
    console.log(`[AUTO-UPDATER] Update downloaded: v${info.version}`);
    const w2 = win();
    if (w2) w2.setProgressBar(-1);
    downloadedVersion = info.version;
    emit("ready", { version: info.version });
  });

  autoUpdater.on("error", (err) => {
    console.log(
      "[AUTO-UPDATER] Update error:",
      err == null ? "unknown" : (err.stack || err).toString(),
    );
    const w2 = win();
    if (w2) w2.setProgressBar(-1);
    emit("error", {
      message: "Couldn't check for updates. We'll try again soon.",
    });
  });
}

/** Manual update check invoked via IPC. */
async function checkForUpdatesDirectly() {
  if (!app.isPackaged) {
    return {
      status: "dev",
      message: "Updates are disabled in development mode.",
    };
  }
  try {
    lastCheckAt = Date.now();
    const res = await autoUpdater.checkForUpdates();
    const latest = res?.updateInfo?.version;
    return {
      status: "ok",
      currentVersion: app.getVersion(),
      updateAvailable: Boolean(latest && latest !== app.getVersion()),
      version: latest,
      releaseNotes: res?.updateInfo?.releaseNotes,
    };
  } catch (err) {
    return { status: "error", message: err.message };
  }
}

/** Last known update status (for renderers that mount later). */
function getUpdateStatus() {
  return lastStatus.currentVersion
    ? lastStatus
    : { state: "idle", currentVersion: app.getVersion() };
}

/** Install a downloaded update immediately. */
function installUpdateNow() {
  if (!downloadedVersion) return false;
  console.log(`[AUTO-UPDATER] Installing v${downloadedVersion} on the user's request`);
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
  return true;
}

module.exports = {
  autoUpdater,
  setupAutoUpdater,
  checkForUpdatesDirectly,
  getUpdateStatus,
  installUpdateNow,
};
