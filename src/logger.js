/**
 * ============================================================================
 * RESPONSIBILITY:
 *   Logging subsystem for the local backend process.
 *   - Automatically creates and manages daily log files in <userData>/logs/.
 *   - Rotates active write streams automatically on calendar day rollover.
 *   - Formats timestamped entries with severity tags (STDOUT, STDERR, ELECTRON).
 *   - Appends session startup banners for each application execution.
 *   - Writes the desktop window's own events to <userData>/logs/ERR, WRN and INF
 *     as <date>-app.log. The engine writes <date>.log next to them (core/logs.py),
 *     in the same line format.
 *   - Keeps login tokens out of every file.
 *
 * CHANGE HISTORY:
 *   - 2026-10-07: Extracted from monolithic main.js into src/ to isolate file
 *                 streaming, stream rotation, and backend logging utilities.
 * ============================================================================
 */

const fs = require("fs");
const path = require("path");
const { inspect } = require("util");

let _currentLogStream = null;
let _currentLogDate = null; // "YYYY-MM-DD" of the open stream

function _getDateTag() {
  return new Date().toISOString().slice(0, 10); // "2026-10-01"
}

function _getTimestamp() {
  return new Date().toISOString(); // "2026-10-01T18:05:23.456Z"
}

/** Live streams and downloads carry the user's login token in their address. */
function redact(text) {
  return String(text)
    .replace(/eyJ[\w-]{8,}\.[\w-]+\.[\w-]*/g, "[token]")
    .replace(/([?&]token=)[^\s&"']+/gi, "$1[hidden]");
}

/** Local date and time, as the engine writes them: "2026-10-01 18:05:23.456" */
function _getLocalTimestamp() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ` +
    `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}.` +
    String(now.getMilliseconds()).padStart(3, "0")
  );
}

/** Writes one event of the desktop window. Kind is ERR, WRN or INF. Never throws. */
function writeAppLog(appDataDir, kind, ...parts) {
  try {
    const time = _getLocalTimestamp();
    const text = parts
      .map((p) => (p instanceof Error ? p.stack || p.message : typeof p === "string" ? p : inspect(p)))
      .join(" ")
      .trim()
      .replace(/\r?\n/g, "\n    ");
    const folder = path.join(getLogsDir(appDataDir), kind);
    fs.mkdirSync(folder, { recursive: true });
    fs.appendFileSync(
      path.join(folder, `${time.slice(0, 10)}-app.log`),
      `${time} | ${kind} | app | ${redact(text)}\n`,
    );
  } catch {
    /* a full disk or a locked file must not stop the app */
  }
}

/** Also sends everything the desktop app reports on its console to the log files. */
function captureConsole(appDataDir) {
  for (const [method, kind] of [["log", "INF"], ["warn", "WRN"], ["error", "ERR"]]) {
    const original = console[method].bind(console);
    console[method] = (...parts) => {
      original(...parts);
      // The engine's output has its own file
      if (!String(parts[0]).startsWith("[BACKEND STD")) writeAppLog(appDataDir, kind, ...parts);
    };
  }
}

/** Deletes backend-<date>.log files older than `days`. The engine cleans up the other folders. */
function removeOldBackendLogs(appDataDir, days = 14) {
  const oldest = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  try {
    for (const name of fs.readdirSync(getLogsDir(appDataDir))) {
      const match = /^backend-(\d{4}-\d\d-\d\d)\.log$/.exec(name);
      if (match && match[1] < oldest) fs.rmSync(path.join(getLogsDir(appDataDir), name), { force: true });
    }
  } catch {
    /* no logs yet */
  }
}

function getLogsDir(appDataDir) {
  return path.join(appDataDir, "logs");
}

function getLogFilePath(appDataDir, dateTag) {
  const date = dateTag || _getDateTag();
  return path.join(getLogsDir(appDataDir), `backend-${date}.log`);
}

/**
 * Returns a writable stream for today's backend log file.
 * Opens a new file whenever the calendar date changes (daily rotation).
 */
function getBackendLogStream(appDataDir) {
  const today = _getDateTag();

  // Rotate if the date has changed since we opened the stream
  if (_currentLogStream && _currentLogDate !== today) {
    try {
      _currentLogStream.end();
    } catch {
      /* ignore */
    }
    _currentLogStream = null;
    _currentLogDate = null;
  }

  if (_currentLogStream) return _currentLogStream;

  try {
    const logsDir = getLogsDir(appDataDir);
    if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

    const logFile = path.join(logsDir, `backend-${today}.log`);
    _currentLogStream = fs.createWriteStream(logFile, {
      flags: "a",
      encoding: "utf8",
    });
    _currentLogDate = today;

    // Write a session-start banner so each app launch is clearly visible in the file
    const banner = `\n${"-".repeat(80)}\n[${_getTimestamp()}] [SESSION START] Orchastic Desktop Backend\n${"-".repeat(80)}\n`;
    _currentLogStream.write(banner);
  } catch (err) {
    console.warn("[LOGGER] Could not open backend log file:", err.message);
    _currentLogStream = null;
  }

  return _currentLogStream;
}

/** Write a single log line with timestamp and level prefix. */
function writeBackendLog(appDataDir, level, text) {
  const stream = getBackendLogStream(appDataDir);
  if (!stream) return;
  const lines = redact(text).replace(/\r/g, "").split("\n");
  for (const line of lines) {
    if (!line.trim()) continue;
    stream.write(`[${_getTimestamp()}] [${level}] ${line}\n`);
  }
}

module.exports = {
  redact,
  writeAppLog,
  captureConsole,
  removeOldBackendLogs,
  getLogsDir,
  getLogFilePath,
  getBackendLogStream,
  writeBackendLog,
  getDateTag: _getDateTag,
  getTimestamp: _getTimestamp,
};
