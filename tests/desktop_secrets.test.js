const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { findProblems, readSecrets } = require("../scripts/check-no-secrets");
const { build } = require("../package.json");

test("The installer check finds secret files and pasted secrets", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orchastic-pack-"));
  try {
    fs.mkdirSync(path.join(dir, "backend"));
    const put = (name, text) => fs.writeFileSync(path.join(dir, "backend", name), text);
    put("main.py", "print('ok')");
    const env = path.join(dir, "env-source.txt");
    fs.writeFileSync(env, "JWT_SECRET=a-very-long-secret\nDB_MODE=cloud\n");
    const secrets = readSecrets(env);
    fs.rmSync(env);
    assert.deepEqual(secrets.map((s) => s.name), ["JWT_SECRET"]);
    assert.deepEqual(findProblems(dir, secrets), []);

    put(".env", "x");
    put("before-upgrade.dump", "x");
    put("config.py", "S = 'a-very-long-secret'");
    assert.equal(findProblems(dir, secrets).length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("The build leaves secrets out and runs the check", () => {
  const { filter } = build.extraResources.find((r) => r.to === "datakarkhana-backend");
  for (const rule of ["!**/.env", "!**/.env.*", "!**/*.dump"]) assert.ok(filter.includes(rule), rule);
  assert.equal(build.afterPack, "./scripts/check-no-secrets.js");
});
