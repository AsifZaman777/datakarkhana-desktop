/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Main process entry point and top-level lifecycle orchestrator.
 *   - Pins the user-data directory so data from earlier product names is kept.
 *   - Configures Chromium flags prior to application ready state.
 *   - Registers IPC listeners across main and renderer contexts.
 *   - Orchestrates the boot sequence in initApp() with friendly splash progress:
 *       1. Workspace preparation (engine components, first-run setup)
 *       2. Marketing engine start and readiness verification
 *       3. Interface resolution
 *       4. Main window presentation and auto-updater initialization
 *   - Hooks into Electron lifecycle events and terminates child processes cleanly.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Decomposed monolithic main.js into modular services under src/.
 *   - 2026-12-22: Easitude rebrand. Friendly, stack-agnostic splash messaging,
 *                 legacy user-data pinning, single auto-updater initialization.
 * ============================================================================
 */

const { app, BrowserWindow, dialog, shell } = require("electron");
const {
  applyChromeCommandLineSwitches,
  pinLegacyUserDataDir,
} = require("./src/config");

// Must run before anything reads app.getPath("userData").
pinLegacyUserDataDir();

const { getLogFilePath } = require("./src/logger");
const { setupAutoUpdater } = require("./src/updater");
const {
  createSplashWindow,
  updateSplashStatus,
  updateSplashStep,
  getSplashWindow,
} = require("./src/splash");
const { createMainWindow, getMainWindow } = require("./src/mainWindow");
const {
  checkBackendHealth,
  startPythonBackend,
  cleanupBackendProcess,
  getPythonProcess,
} = require("./src/backend");
const {
  cleanupFrontendProcess,
  resolveFrontendTarget,
} = require("./src/frontend");
const { registerIpcHandlers } = require("./src/ipc");

// Apply required Chromium flags before app ready
applyChromeCommandLineSwitches();

// Register all IPC listeners
registerIpcHandlers();

// Single-instance lock: a second launch focuses the existing window instead of
// fighting over the local engine port.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = getMainWindow() || getSplashWindow();
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

function cleanupChildProcesses() {
  cleanupBackendProcess();
  cleanupFrontendProcess();
}

/**
 * Translate low-level setup progress into plain language. Nothing about
 * runtimes, packages or ports is ever shown to the user.
 */
function friendlySetupMessage(raw, percent) {
  const msg = String(raw || "").toLowerCase();
  const pct =
    typeof percent === "number" && percent > 0 && percent < 100
      ? ` · ${Math.round(percent)}%`
      : "";
  if (msg.includes("error") || msg.includes("fail"))
    return "Setup ran into a problem";
  if (msg.includes("download")) return `Downloading engine components${pct}`;
  if (msg.includes("extract")) return "Unpacking engine components";
  if (msg.includes("install"))
    return "Installing components (first launch only)";
  if (
    msg.includes("detected") ||
    msg.includes("active") ||
    msg.includes("success") ||
    msg.includes("ready")
  )
    return "Engine components ready";
  if (msg.includes("connect")) return "Connecting to update server";
  return "Preparing your workspace";
}

let updaterStarted = false;
function openMainWindow() {
  createMainWindow({
    onShow: (win) => {
      if (updaterStarted) return;
      updaterStarted = true;
      setupAutoUpdater(() => getMainWindow() || win);
    },
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function initApp() {
  const appDataDir = app.getPath("userData");
  createSplashWindow();

  try {
    await wait(400);

    // ── Stage 1: Workspace ─────────────────────────────────
    updateSplashStep("workspace", "active", "Checking your workspace", 5);

    let isBackendHealthy = await checkBackendHealth();
    if (!isBackendHealthy) {
      const started = await startPythonBackend((msg, percent) => {
        updateSplashStep(
          "workspace",
          "active",
          friendlySetupMessage(msg, percent),
          percent,
        );
      });
      if (started === false) {
        updateSplashStep(
          "workspace",
          "error",
          "We couldn't prepare the workspace",
        );
        return;
      }
      updateSplashStep("workspace", "done", "Workspace ready");

      // ── Stage 2: Marketing engine ─────────────────────────
      updateSplashStep("engine", "active", "Warming up the marketing engine");

      const engineStart = Date.now();
      const TIMEOUT_MS = 45000;
      let engineExited = false;
      const logFilePath = getLogFilePath(appDataDir);

      while (Date.now() - engineStart < TIMEOUT_MS) {
        await wait(700);
        isBackendHealthy = await checkBackendHealth();
        if (isBackendHealthy) break;
        if (!getPythonProcess()) {
          engineExited = true;
          break;
        }
        const elapsed = Date.now() - engineStart;
        const pct = Math.min(95, Math.round((elapsed / 20000) * 100));
        const hint =
          elapsed > 15000
            ? "Almost there — first start can take a little longer"
            : "Warming up the marketing engine";
        updateSplashStep("engine", "active", hint, pct);
      }

      if (isBackendHealthy) {
        updateSplashStep("engine", "done", "Marketing engine running");
      } else {
        updateSplashStep(
          "engine",
          "error",
          engineExited
            ? "The marketing engine stopped unexpectedly"
            : "The marketing engine is taking too long",
        );
        const res = dialog.showMessageBoxSync(
          getSplashWindow() || getMainWindow(),
          {
            type: "error",
            title: "orchastic couldn't start",
            message: "The orchastic marketing engine didn't start.",
            detail:
              "Try restarting orchastic. If it keeps happening, make sure your antivirus isn't blocking orchastic, " +
              "then send the diagnostic log to support.",
            buttons: ["Open Diagnostic Log", "Exit"],
            defaultId: 0,
            cancelId: 1,
          },
        );
        if (res === 0) shell.openPath(logFilePath);
        app.quit();
        return;
      }
    } else {
      updateSplashStep("workspace", "done", "Workspace ready");
      updateSplashStep("engine", "done", "Marketing engine running");
    }

    // ── Stage 3: Interface ────────────────────────────────
    updateSplashStep("interface", "active", "Loading your dashboard");
    await resolveFrontendTarget({ updateSplashStep, updateSplashStatus });
    updateSplashStep("interface", "done", "Interface ready");

    // ── Stage 4: Launch ───────────────────────────────────
    updateSplashStep("launch", "active", "Opening orchastic");
    await wait(350);
    updateSplashStep("launch", "done", "Ready");
    await wait(450);

    openMainWindow();
  } catch (err) {
    console.error("[ELECTRON] Fatal error during initApp:", err);
    updateSplashStep("launch", "error", "Unexpected startup problem");
    dialog.showErrorBox(
      "orchastic couldn't start",
      "Something unexpected happened while starting orchastic. Please restart the app.\n\n" +
        "If the problem continues, contact support and include the diagnostic log.",
    );
  }
}

// ── Lifecycle & Clean Process Termination ─────────────────────────────────

app.on("before-quit", cleanupChildProcesses);
app.on("will-quit", cleanupChildProcesses);
process.on("SIGINT", () => {
  cleanupChildProcesses();
  process.exit(0);
});
process.on("SIGTERM", () => {
  cleanupChildProcesses();
  process.exit(0);
});

if (gotLock) app.whenReady().then(initApp);

app.on("window-all-closed", () => {
  // Splash closing hands over to the main window — don't quit during that gap.
  if (getSplashWindow()) return;
  cleanupChildProcesses();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  // macOS: the engine is stopped when the last window closes, so re-run the
  // full boot sequence (it reuses a healthy engine if one is still running).
  if (BrowserWindow.getAllWindows().length === 0) {
    initApp();
  }
});
