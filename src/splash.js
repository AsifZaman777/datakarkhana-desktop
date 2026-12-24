/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Startup splash screen window and boot progress presentation.
 *   - Creates a frameless, draggable BrowserWindow shown while the app boots.
 *   - Presents a branded, user-friendly progress experience: overall progress
 *     bar with percentage, four plain-language stages, and a rotating tips
 *     carousel. Never surfaces implementation details (runtimes, ports, stack).
 *   - Exposes safe update helpers (stage state + optional percent, status text).
 *   - Minimize / quit controls via a dedicated, minimal splash preload.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Extracted from monolithic main.js into src/.
 *   - 2026-12-22: Easitude rebrand. Redesigned splash: weighted overall progress
 *                 bar, friendly stage names, tips carousel, window controls.
 * ============================================================================
 */

const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");
const { ICON_PATH } = require("./config");

let splashWindow = null;
let ipcRegistered = false;

/** Stage ids used by main.js → friendly labels shown to the user. */
const STAGES = [
  { id: "workspace", label: "Preparing workspace", weight: 35 },
  { id: "engine", label: "Starting marketing engine", weight: 40 },
  { id: "interface", label: "Loading interface", weight: 20 },
  { id: "launch", label: "Opening orchastic", weight: 5 },
];

const TIPS = [
  "Find verified business leads from any city in a few clicks.",
  "Schedule recurring WhatsApp follow-ups so no lead goes cold.",
  "Personalise every message with {name} and smart variants.",
  "Export any dataset to Excel or CSV in one click.",
  "Your leads and sessions stay private on this computer.",
  "Use the credit calculator to buy exactly what you need.",
];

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
  const tipsJson = JSON.stringify(TIPS);
  const stageMarkup = STAGES.map(
    (s, i) => `
      <li class="stage" id="stage-${s.id}">
        <span class="stage-icon"><span class="num">${i + 1}</span></span>
        <span class="stage-label">${s.label}</span>
      </li>`,
  ).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<title>orchastic</title>
<style>
  :root {
    --bg: #0a0f1c; --panel: #0f1626; --line: rgba(255,255,255,0.07);
    --text: #f1f5f9; --muted: #8391a7; --dim: #4b5870;
    --brand-1: #22d3ee; --brand-2: #6366f1; --ok: #34d399; --err: #f87171;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; }
  body {
    font-family: "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, Inter, Roboto, sans-serif;
    background: transparent; color: var(--text); user-select: none; overflow: hidden;
  }
  .card {
    position: relative; height: 100%; border-radius: 18px; overflow: hidden;
    background:
      radial-gradient(120% 80% at 100% 0%, rgba(99,102,241,0.18), transparent 55%),
      radial-gradient(90% 70% at 0% 100%, rgba(34,211,238,0.12), transparent 60%),
      var(--bg);
    border: 1px solid var(--line);
    display: flex; flex-direction: column; padding: 22px 26px 20px;
    -webkit-app-region: drag;
  }
  .orb { position: absolute; border-radius: 50%; filter: blur(40px); opacity: .35; pointer-events: none; }
  .orb.a { width: 160px; height: 160px; background: var(--brand-2); top: -60px; right: -40px; animation: float 9s ease-in-out infinite; }
  .orb.b { width: 140px; height: 140px; background: var(--brand-1); bottom: -70px; left: -40px; animation: float 11s ease-in-out infinite reverse; }
  @keyframes float { 50% { transform: translate(-14px, 12px); } }

  header { display: flex; align-items: center; justify-content: space-between; position: relative; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .mark {
    width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;
    background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
    box-shadow: 0 8px 24px rgba(99,102,241,0.35); font-weight: 800; font-size: 20px; color: #fff;
    position: relative;
  }
  .mark::after {
    content: ""; position: absolute; inset: -4px; border-radius: 15px;
    border: 1.5px solid rgba(34,211,238,0.45); animation: pulse 2.2s ease-out infinite;
  }
  @keyframes pulse { 0% { opacity: .9; transform: scale(.94); } 100% { opacity: 0; transform: scale(1.18); } }
  .name { font-size: 19px; font-weight: 700; letter-spacing: .2px; }
  .tag { font-size: 11.5px; color: var(--muted); margin-top: 1px; }
  .controls { display: flex; gap: 6px; -webkit-app-region: no-drag; }
  .ctl {
    width: 28px; height: 28px; border-radius: 8px; border: 1px solid transparent; background: transparent;
    color: var(--muted); font-size: 15px; line-height: 1; cursor: pointer; display: grid; place-items: center;
    transition: background .15s, color .15s;
  }
  .ctl:hover { background: rgba(255,255,255,0.07); color: var(--text); }
  .ctl.close:hover { background: rgba(248,113,113,0.16); color: var(--err); }
  .ctl:focus-visible { outline: 2px solid var(--brand-1); outline-offset: 1px; }

  main { flex: 1; display: flex; flex-direction: column; justify-content: center; position: relative; }
  .headline { font-size: 17px; font-weight: 650; min-height: 24px; transition: opacity .25s; }
  .detail { font-size: 12.5px; color: var(--muted); margin-top: 4px; min-height: 18px; transition: opacity .25s; }

  .progress-row { display: flex; align-items: center; gap: 12px; margin-top: 16px; }
  .track { flex: 1; height: 8px; border-radius: 999px; background: rgba(255,255,255,0.06); overflow: hidden; position: relative; }
  .fill {
    height: 100%; width: 0%; border-radius: 999px; position: relative;
    background: linear-gradient(90deg, var(--brand-1), var(--brand-2));
    box-shadow: 0 0 12px rgba(34,211,238,0.45);
  }
  .fill::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent);
    animation: shimmer 1.6s linear infinite; transform: translateX(-100%);
  }
  @keyframes shimmer { to { transform: translateX(100%); } }
  .pct { font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 650; width: 44px; text-align: right; color: var(--text); }
  body.error .fill { background: var(--err); box-shadow: none; }
  body.error .fill::after { display: none; }
  body.done .fill { background: linear-gradient(90deg, var(--ok), var(--brand-1)); }

  .stages { list-style: none; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 18px; }
  .stage {
    display: flex; flex-direction: column; align-items: center; gap: 7px; text-align: center;
    padding: 10px 6px; border-radius: 12px; border: 1px solid var(--line); background: rgba(255,255,255,0.02);
    transition: border-color .3s, background .3s, transform .3s;
  }
  .stage-icon {
    width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center;
    background: rgba(255,255,255,0.06); color: var(--dim); font-size: 12px; font-weight: 700; position: relative;
  }
  .stage-label { font-size: 11px; color: var(--dim); line-height: 1.25; transition: color .3s; }
  .stage.active { border-color: rgba(34,211,238,0.35); background: rgba(34,211,238,0.06); transform: translateY(-2px); }
  .stage.active .stage-icon { color: var(--brand-1); background: rgba(34,211,238,0.12); }
  .stage.active .stage-icon::before {
    content: ""; position: absolute; inset: -3px; border-radius: 50%;
    border: 2px solid transparent; border-top-color: var(--brand-1); animation: spin .8s linear infinite;
  }
  .stage.active .stage-label { color: var(--text); }
  .stage.done .stage-icon { background: rgba(52,211,153,0.16); color: var(--ok); }
  .stage.done .stage-label { color: #a7f3d0; }
  .stage.error { border-color: rgba(248,113,113,0.4); background: rgba(248,113,113,0.06); }
  .stage.error .stage-icon { background: rgba(248,113,113,0.16); color: var(--err); }
  .stage.error .stage-label { color: #fecaca; }
  @keyframes spin { to { transform: rotate(360deg); } }

  footer {
    position: relative; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line);
    display: flex; align-items: center; gap: 12px; -webkit-app-region: no-drag;
  }
  .tip-badge { font-size: 10px; font-weight: 700; letter-spacing: .8px; text-transform: uppercase; color: var(--brand-1); white-space: nowrap; }
  .tip { flex: 1; font-size: 12px; color: var(--muted); min-height: 32px; display: flex; align-items: center; transition: opacity .3s; cursor: pointer; }
  .dots { display: flex; gap: 5px; }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.15); border: 0; cursor: pointer; padding: 0; transition: background .2s, width .2s; }
  .dot.on { width: 16px; border-radius: 999px; background: var(--brand-1); }
  .meta { position: absolute; right: 0; bottom: -16px; font-size: 10px; color: var(--dim); }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
</style>
</head>
<body>
  <div class="card">
    <div class="orb a"></div><div class="orb b"></div>
    <header>
      <div class="brand">
        <div class="mark" aria-hidden="true">E</div>
        <div>
          <div class="name">orchastic</div>
          <div class="tag">Growth on autopilot · v${appVersion}</div>
        </div>
      </div>
      <div class="controls">
        <button class="ctl" id="btn-min" title="Minimize" aria-label="Minimize">&#8211;</button>
        <button class="ctl close" id="btn-quit" title="Quit" aria-label="Quit">&#215;</button>
      </div>
    </header>

    <main>
      <div class="headline" id="headline">Getting things ready…</div>
      <div class="detail" id="detail">This only takes a moment.</div>
      <div class="progress-row" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="bar">
        <div class="track"><div class="fill" id="fill"></div></div>
        <div class="pct" id="pct">0%</div>
      </div>
      <ul class="stages">${stageMarkup}</ul>
    </main>

    <footer>
      <span class="tip-badge">Tip</span>
      <div class="tip" id="tip" title="Next tip"></div>
      <div class="dots" id="dots"></div>
    </footer>
  </div>

<script>
  const STAGES = ${stagesJson};
  const TIPS = ${tipsJson};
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
      const [, b] = ranges[active.id];
      const ceiling = b - (b - ranges[active.id][0]) * 0.08;
      if (target < ceiling) target += (ceiling - target) * 0.004;
    }
    shown += (target - shown) * 0.08;
    if (Math.abs(target - shown) < 0.05) shown = target;
    const v = Math.min(100, shown);
    document.getElementById('fill').style.width = v.toFixed(2) + '%';
    document.getElementById('pct').textContent = Math.floor(v) + '%';
    document.getElementById('bar').setAttribute('aria-valuenow', String(Math.floor(v)));
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function setText(id, text) {
    const el = document.getElementById(id);
    if (!el || el.textContent === text) return;
    el.style.opacity = '0';
    setTimeout(() => { el.textContent = text; el.style.opacity = '1'; }, 140);
  }

  // Called from the main process.
  window.setStage = function (id, status, detail, pct) {
    if (!state[id]) return;
    // Mark earlier stages done when a later one starts.
    if (status === 'active' || status === 'done') {
      for (const s of STAGES) { if (s.id === id) break; if (state[s.id].status !== 'done') state[s.id].status = 'done'; }
    }
    state[id].status = status;
    state[id].pct = typeof pct === 'number' ? pct : (status === 'active' ? state[id].pct : null);
    STAGES.forEach((s, i) => {
      const el = document.getElementById('stage-' + s.id);
      const st = state[s.id].status;
      el.className = 'stage ' + (st === 'pending' ? '' : st);
      el.querySelector('.stage-icon').innerHTML =
        st === 'done' ? '&#10003;' : st === 'error' ? '!' : '<span class="num">' + (i + 1) + '</span>';
    });
    const stage = STAGES.find(s => s.id === id);
    if (status === 'error') {
      failed = true; document.body.classList.add('error');
      setText('headline', 'Something went wrong');
    } else if (status === 'active') {
      setText('headline', stage.label + '…');
    }
    if (detail) setText('detail', detail);
    target = Math.max(target, computeTarget());
    if (id === 'launch' && status === 'done') {
      target = 100; document.body.classList.add('done');
      setText('headline', 'All set — welcome back!');
    }
  };
  window.setStatus = function (text) { if (text) setText('detail', text); };

  // ── Tips carousel (click tip or dots to browse) ──
  let tipIndex = Math.floor(Math.random() * TIPS.length), tipTimer = null;
  const dots = document.getElementById('dots');
  TIPS.forEach((_, i) => {
    const d = document.createElement('button');
    d.className = 'dot'; d.setAttribute('aria-label', 'Tip ' + (i + 1));
    d.addEventListener('click', () => showTip(i, true));
    dots.appendChild(d);
  });
  function showTip(i, manual) {
    tipIndex = (i + TIPS.length) % TIPS.length;
    setText('tip', TIPS[tipIndex]);
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === tipIndex));
    clearInterval(tipTimer);
    tipTimer = setInterval(() => showTip(tipIndex + 1), manual ? 7000 : 4500);
  }
  document.getElementById('tip').addEventListener('click', () => showTip(tipIndex + 1, true));
  showTip(tipIndex);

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
    width: 560,
    height: 400,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    transparent: true,
    backgroundColor: "#00000000",
    show: false,
    center: true,
    title: "orchastic",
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

/** Update the friendly detail line under the headline. */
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
