const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { resolveDataFolder } = require("../src/config");

function withAppData(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orchastic-appdata-"));
  const put = (folder, text) => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.writeFileSync(path.join(dir, folder, "data.txt"), text);
  };
  try {
    run(dir, put);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const read = (folder) => fs.readFileSync(path.join(folder, "data.txt"), "utf8");

test("The folder of an earlier version becomes 'orchastic' with everything in it", () => {
  for (const old of ["Easitude", "datakhuji", "DataKarkhana Desktop"]) {
    withAppData((dir, put) => {
      put(old, old);
      fs.mkdirSync(path.join(dir, "orchastic")); // left empty by 2.3.11
      const folder = resolveDataFolder(dir);
      assert.equal(folder, path.join(dir, "orchastic"));
      assert.equal(read(folder), old);
      assert.deepEqual(fs.readdirSync(dir), ["orchastic"]);
    });
  }
});

test("A new computer gets 'orchastic', and existing data there is never replaced", () => {
  withAppData((dir, put) => {
    assert.equal(resolveDataFolder(dir), path.join(dir, "orchastic"));
    put("orchastic", "new");
    put("datakhuji", "old");
    assert.equal(read(resolveDataFolder(dir)), "new");
    assert.equal(read(path.join(dir, "datakhuji")), "old");
  });
});

test("The old folder stays in use while it cannot be renamed", () => {
  withAppData((dir, put) => {
    put("Datakhuji", "old");
    const locked = { ...fs, renameSync: () => { throw new Error("EPERM"); } };
    const folder = resolveDataFolder(dir, locked);
    assert.equal(folder, path.join(dir, "Datakhuji"));
    assert.equal(read(folder), "old");
  });
});
