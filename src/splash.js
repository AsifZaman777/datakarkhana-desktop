/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Startup splash screen window and boot progress presentation.
 *   - Creates a frameless, draggable BrowserWindow shown while the app boots.
 *   - Presents a formal product splash: logo, product name, version, one status
 *     line and a thin overall progress bar along the bottom edge.
 *     Never surfaces implementation details (runtimes, ports, stack).
 *   - Exposes safe update helpers (stage state + optional percent, status text).
 *   - Minimize / quit controls via a dedicated, minimal splash preload.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Extracted from monolithic main.js into src/.
 *   - 2026-12-22: Easitude rebrand. Redesigned splash: weighted overall progress
 *                 bar, friendly stage names, tips carousel, window controls.
 *   - 2026-12-27: Orchastic capitalisation. Formal splash with the real logo;
 *                 stage cards, tips and decorative animation removed.
 * ============================================================================
 */

const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");
const { ICON_PATH } = require("./config");

let splashWindow = null;
let ipcRegistered = false;

/** Stage ids used by main.js → friendly labels shown to the user. */
const STAGES = [
  { id: "workspace", label: "Preparing workspace", weight: 35 },
  { id: "engine", label: "Starting engine", weight: 40 },
  { id: "interface", label: "Loading interface", weight: 20 },
  { id: "launch", label: "Opening Orchastic", weight: 5 },
];

/** Logo as a data URI: the splash page is itself a data: URL and cannot load files. */
function getLogoDataUri() {
  try {
    return `data:image/png;base64,${fs.readFileSync(ICON_PATH).toString("base64")}`;
  } catch {
    return "";
  }
}

function registerSplashIpc() {
  if (ipcRegistered) return;
  ipcRegistered = true;
  ipcMain.on("splash:minimize", () => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.minimize();
  });
  ipcMain.on("splash:quit", () => {
    app.quit();
  });
}

function buildSplashHtml(appVersion) {
  const stagesJson = JSON.stringify(STAGES);
  const logo = getLogoDataUri();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<title>Orchastic</title>
<style>
  :root {
    --bg: #0a0f1c; --line: rgba(255,255,255,0.10);
    --text: #f1f5f9; --muted: #94a3b8; --dim: #7c8aa1;
    --brand-1: #22d3ee; --brand-2: #6366f1; --err: #f87171;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; }
  body {
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    background: var(--bg); color: var(--text); user-select: none; overflow: hidden;
  }
  .splash {
    position: relative; height: 100%; display: flex; flex-direction: column;
    background: linear-gradient(135deg, var(--bg) 45%, #151a3a 100%);
    border: 1px solid var(--line); -webkit-app-region: drag;
  }
  .controls { position: absolute; top: 0; right: 0; display: flex; -webkit-app-region: no-drag; }
  .ctl {
    width: 36px; height: 28px; border: 0; background: transparent; color: var(--dim);
    font-size: 15px; line-height: 1;
  }
  .ctl:hover { background: rgba(255,255,255,0.08); color: var(--text); }
  .ctl.close:hover { background: #c42b1c; color: #fff; }
  .ctl:focus-visible { outline: 2px solid var(--brand-1); outline-offset: -2px; }

  .product { flex: 1; display: flex; align-items: center; gap: 32px; padding: 20px 48px 0; }
  .logo { width: 120px; height: 120px; flex: none; }
  .name { font-size: 46px; font-weight: 600; letter-spacing: -0.5px; line-height: 1.1; }
  .tagline { font-size: 14px; color: var(--muted); margin-top: 6px; }
  .version { font-size: 13px; color: var(--dim); margin-top: 16px; }

  .status {
    display: flex; justify-content: space-between; align-items: baseline; gap: 24px;
    padding: 0 20px 10px; font-size: 12px; color: var(--muted);
  }
  #detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .copyright { flex: none; color: var(--dim); }
  .track { height: 4px; background: rgba(255,255,255,0.08); }
  .fill { height: 100%; width: 0%; background: linear-gradient(90deg, var(--brand-1), var(--brand-2)); }
  body.error .fill { background: var(--err); }
  body.error #detail { color: var(--err); }
</style>
</head>
<body>
  <div class="splash">
    <div class="controls">
      <button class="ctl" id="btn-min" title="Minimize" aria-label="Minimize">&#8211;</button>
      <button class="ctl close" id="btn-quit" title="Quit" aria-label="Quit">&#215;</button>
    </div>

    <div class="product">
      ${logo ? `<img class="logo" src="${logo}" alt="">` : ""}
      <div>
        <h1 class="name">Orchastic</h1>
        <div class="tagline">Business, beautifully orchestrated.</div>
        <div class="version">Version ${appVersion}</div>
      </div>
    </div>

    <div class="status">
      <span id="detail" role="status">Starting…</span>
      <span class="copyright">© ${new Date().getFullYear()} Orchastic</span>
    </div>
    <div class="track" role="progressbar" aria-label="Startup progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="bar">
      <div class="fill" id="fill"></div>
    </div>
  </div>

<script>
  const STAGES = ${stagesJson};
  const state = {}; STAGES.forEach(s => state[s.id] = { status: 'pending', pct: null });
  let shown = 0, target = 0, failed = false;

  // ── Stage ranges on the overall bar ──
  const ranges = {}; let acc = 0;
  STAGES.forEach(s => { ranges[s.id] = [acc, acc + s.weight]; acc += s.weight; });

  function computeTarget() {
    let t = 0;
    for (const s of STAGES) {
      const [a, b] = ranges[s.id]; const st = state[s.id];
      if (st.status === 'done') t = b;
      else if (st.status === 'active') {
        if (typeof st.pct === 'number') t = a + (b - a) * Math.min(1, Math.max(0, st.pct / 100)) * 0.98;
        else t = Math.max(t, a + (b - a) * 0.1);
        break;
      } else break;
    }
    return t;
  }

  function tick() {
    // Creep gently inside the active stage so the bar never looks frozen.
    const active = STAGES.find(s => state[s.id].status === 'active');
    if (active && !failed) {
      const [a, b] = ranges[active.id];
      const ceiling = b - (b - a) * 0.08;
      if (target < ceiling) target += (ceiling - target) * 0.004;
    }
    shown += (target - shown) * 0.08;
    if (Math.abs(target - shown) < 0.05) shown = target;
    const v = Math.min(100, shown);
    document.getElementById('fill').style.width = v.toFixed(2) + '%';
    document.getElementById('bar').setAttribute('aria-valuenow', String(Math.floor(v)));
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // Called from the main process.
  window.setStatus = function (text) {
    if (text) document.getElementById('detail').textContent = text;
  };
  window.setStage = function (id, status, detail, pct) {
    if (!state[id]) return;
    // Mark earlier stages done when a later one starts.
    if (status === 'active' || status === 'done') {
      for (const s of STAGES) { if (s.id === id) break; state[s.id].status = 'done'; }
    }
    state[id].status = status;
    state[id].pct = typeof pct === 'number' ? pct : (status === 'active' ? state[id].pct : null);
    if (status === 'error') { failed = true; document.body.classList.add('error'); }
    window.setStatus(detail || STAGES.find(s => s.id === id).label + '…');
    target = Math.max(target, computeTarget());
    if (id === 'launch' && status === 'done') target = 100;
  };

  // ── Window controls ──
  document.getElementById('btn-min').addEventListener('click', () => window.splashAPI && window.splashAPI.minimize());
  document.getElementById('btn-quit').addEventListener('click', () => window.splashAPI && window.splashAPI.quit());
</script>
</body>
</html>`;
}

function createSplashWindow() {
  registerSplashIpc();

  splashWindow = new BrowserWindow({
    width: 600,
    height: 340,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: "#0a0f1c",
    show: false,
    center: true,
    title: "Orchastic",
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, "splash-preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  splashWindow.once("ready-to-show", () => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
  });
  splashWindow.on("closed", () => {
    splashWindow = null;
  });

  const html = buildSplashHtml(app.getVersion());
  splashWindow.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
  );
  return splashWindow;
}

function runInSplash(js) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.executeJavaScript(js).catch(() => {});
  }
}

/** Update the status line above the progress bar. */
function updateSplashStatus(text) {
  runInSplash(
    `typeof setStatus === 'function' && setStatus(${JSON.stringify(text ?? "")});`,
  );
}

/**
 * Update a boot stage.
 * @param {'workspace'|'engine'|'interface'|'launch'} stageId
 * @param {'pending'|'active'|'done'|'error'} state
 * @param {string} [detail]   Friendly, non-technical text
 * @param {number} [percent]  Optional 0–100 progress within the stage
 */
function updateSplashStep(stageId, state, detail, percent) {
  runInSplash(
    `typeof setStage === 'function' && setStage(${JSON.stringify(stageId)}, ${JSON.stringify(state)}, ${JSON.stringify(
      detail ?? null,
    )}, ${typeof percent === "number" ? percent : "undefined"});`,
  );
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
}

function getSplashWindow() {
  return splashWindow;
}

module.exports = {
  STAGES,
  createSplashWindow,
  updateSplashStatus,
  updateSplashStep,
  closeSplashWindow,
  getSplashWindow,
};
