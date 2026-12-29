const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const logger = require("../src/logger");

const newFolder = () => fs.mkdtempSync(path.join(os.tmpdir(), "orchastic-logs-"));
// Put together here, so secret scanners do not take this made-up token for a leaked one
const TOKEN = ['{"alg":"HS256"}', '{"sub":"1"}', "made-up signature"]
  .map((part) => Buffer.from(part).toString("base64url"))
  .join(".");

function readKind(folder, kind) {
  const dir = path.join(folder, "logs", kind);
  return fs.readdirSync(dir).map((n) => {
    assert.match(n, /^\d{4}-\d\d-\d\d-app\.log$/);
    return fs.readFileSync(path.join(dir, n), "utf8");
  }).join("");
}

test("Login tokens are removed from log text", () => {
  for (const text of [`GET /ws/1/stream?token=${TOKEN} 200`, `/x?a=1&token=opaque-value&b=2`]) {
    const clean = logger.redact(text);
    assert.ok(!clean.includes(TOKEN) && !clean.includes("opaque-value"), clean);
  }
  assert.ok(logger.redact("/x?token=opaque&b=2").endsWith("&b=2"));
});

test("Console output goes to the folder of its kind, engine output does not", () => {
  const folder = newFolder();
  const original = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  try {
    logger.captureConsole(folder);
    console.log("[ELECTRON] started");
    console.warn("careful");
    console.error("[ELECTRON] failed:", new Error("cause"));
    console.error("[BACKEND STDERR] engine text");
  } finally {
    Object.assign(console, original);
  }
  assert.match(readKind(folder, "INF"), /^\d{4}-\d\d-\d\d [\d:.]+ \| INF \| app \| \[ELECTRON\] started\n$/);
  assert.match(readKind(folder, "WRN"), /careful/);
  const errors = readKind(folder, "ERR");
  assert.match(errors, /failed: Error: cause/);
  assert.doesNotMatch(errors, /engine text/);
  fs.rmSync(folder, { recursive: true });
});

test("Only old backend logs are removed", () => {
  const folder = newFolder();
  const logs = path.join(folder, "logs");
  fs.mkdirSync(logs);
  const today = new Date().toISOString().slice(0, 10);
  const keep = [`backend-${today}.log`, "2020-01-01_campaigns.log", "notes.txt"];
  for (const name of [...keep, "backend-2020-01-01.log"]) fs.writeFileSync(path.join(logs, name), "x");
  logger.removeOldBackendLogs(folder);
  assert.deepEqual(fs.readdirSync(logs).sort(), keep.sort());
  fs.rmSync(folder, { recursive: true });
});
