/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Centralized configuration management for the desktop application.
 *   - Defines network ports (backend: 8000, frontend: 3000) and service URLs.
 *   - Resolves filesystem paths for root assets (icons, preload scripts).
 *   - Manages dynamic frontend URL state (local vs cloud Vercel fallback).
 *   - Sets Chromium security and networking command-line switches.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Extracted from monolithic main.js into src/ to eliminate
 *                 hardcoded constants and decouple configuration from process
 *                 lifecycle management.
 * ============================================================================
 */

const { app } = require("electron");
const path = require("path");

const BACKEND_PORT = 8000;
const FRONTEND_PORT = 3000;
const CLOUD_FRONTEND_URL = "https://datakarkhana-frontend.vercel.app";
const LOCAL_FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
const BACKEND_HEALTH_URL = `http://127.0.0.1:${BACKEND_PORT}/api/health`;

const APP_ROOT = path.resolve(__dirname, "..");
const ICON_PATH = path.join(APP_ROOT, "icon.png");
const PRELOAD_PATH = path.join(APP_ROOT, "preload.js");

let isPackaged = false;
try {
  isPackaged = app && app.isPackaged;
} catch {
  isPackaged = false;
}

let frontendBaseUrl = (
  process.env.FRONTEND_URL ||
  (isPackaged ? CLOUD_FRONTEND_URL : LOCAL_FRONTEND_URL)
).replace(/\/$/, "");

function getFrontendBaseUrl() {
  return frontendBaseUrl;
}

function setFrontendBaseUrl(url) {
  frontendBaseUrl = (url || "").replace(/\/$/, "");
}

function getFrontendAuthUrl() {
  return `${frontendBaseUrl}/auth`;
}

function getFrontendDevUrl() {
  return getFrontendAuthUrl();
}

/** Folder names of earlier versions, newest first. Only used to find and rename them. */
const OLD_DATA_FOLDERS = [
  "Easitude",
  "Datakhuji",
  "datakhuji",
  "DataKarkhana Desktop",
  "DataKarkhana",
  "datakarkhana",
  "datakarkhana-desktop",
];

/**
 * All local data (database, messaging sessions, AI models, results) lives in one
 * folder called "orchastic". The folder of an earlier version is renamed to it,
 * so nothing has to be copied and nothing is lost. If Windows refuses because a
 * file is still open, the old folder is used this time and renamed on a later start.
 */
function resolveDataFolder(appData, files = require("fs")) {
  const target = path.join(appData, "orchastic");
  const hasData = (dir) => {
    try {
      return files.readdirSync(dir).length > 0;
    } catch {
      return false;
    }
  };

  if (hasData(target)) return target;
  const old = OLD_DATA_FOLDERS.map((name) => path.join(appData, name)).find(hasData);
  if (!old) return target;
  try {
    if (files.existsSync(target)) files.rmdirSync(target); // only works on an empty folder
    files.renameSync(old, target);
    return target;
  } catch (err) {
    console.warn(`[ELECTRON] Data folder not renamed yet: ${err.message}`);
    return old;
  }
}

/** Must run before app "ready" and before anything reads userData. */
function setDataFolder() {
  try {
    app.setPath("userData", resolveDataFolder(app.getPath("appData")));
  } catch (err) {
    console.error("[ELECTRON] Could not choose the data folder:", err);
  }
}

/**
 * Configure Chromium command-line switches to allow local backend communication
 * and prevent site isolation / network blocks.
 */
function applyChromeCommandLineSwitches() {
  try {
    const cacheDir = path.join(app.getPath("temp"), "orchastic-desktop-cache");
    app.commandLine.appendSwitch("disk-cache-dir", cacheDir);
  } catch {
    // Fallback to default cache path
  }
  app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
  app.commandLine.appendSwitch("disable-site-isolation-trials");
  app.commandLine.appendSwitch("allow-running-insecure-content");
  app.commandLine.appendSwitch(
    "disable-features",
    "BlockInsecurePrivateNetworkRequests",
  );
  app.commandLine.appendSwitch("disable-web-security");
}

module.exports = {
  BACKEND_PORT,
  FRONTEND_PORT,
  CLOUD_FRONTEND_URL,
  LOCAL_FRONTEND_URL,
  BACKEND_HEALTH_URL,
  APP_ROOT,
  ICON_PATH,
  PRELOAD_PATH,
  getFrontendBaseUrl,
  setFrontendBaseUrl,
  getFrontendAuthUrl,
  getFrontendDevUrl,
  applyChromeCommandLineSwitches,
  resolveDataFolder,
  setDataFolder,
};
