/**
 * Runs after electron-builder has packed the app and before it makes the installer.
 * Stops the build if a secret or a database file is inside. Also usable by hand:
 *   node scripts/check-no-secrets.js <folder>
 */
const fs = require("fs");
const path = require("path");

const FORBIDDEN_FILE = /^\.env(\..*)?$|\.(dump|sql|db|db-wal|db-shm|sqlite3?|pem|key)$|^(\.license_cache|license)\.json$/i;
const SECRET_NAME = /SECRET|PASSWORD|KEY|TOKEN|DATABASE_URL|DB_URL|POSTGRES_URL/;
const ENV_FILE = path.resolve(__dirname, "..", "..", "datakarkhana-backend", ".env");
const MAX_SCAN_BYTES = 20 * 1024 * 1024;

/** The real secret values on the computer that builds, so a copy pasted into the code is found too. */
function readSecrets(envFile = ENV_FILE) {
  if (!fs.existsSync(envFile)) return [];
  return fs
    .readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/))
    .filter((m) => m && SECRET_NAME.test(m[1]))
    .map(([, name, value]) => ({ name, value: value.trim().replace(/^["']|["']$/g, "") }))
    .filter(({ value }) => value.length >= 8);
}

function findProblems(folder, secrets) {
  const problems = [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath || entry.path, entry.name);
    if (FORBIDDEN_FILE.test(entry.name)) {
      problems.push(file);
      continue;
    }
    // app.asar holds the app's own code and must be checked whatever its size
    if (fs.statSync(file).size > MAX_SCAN_BYTES && entry.name !== "app.asar") continue;
    const content = fs.readFileSync(file);
    for (const { name, value } of secrets) {
      if (content.includes(value)) problems.push(`${file} (contains ${name})`);
    }
  }
  return problems;
}

async function afterPack(context) {
  const problems = findProblems(context.appOutDir, readSecrets());
  if (problems.length) {
    throw new Error(`Build stopped. These must not be given to customers:\n  ${problems.join("\n  ")}`);
  }
  console.log("  • no secrets or database files in the package");
}

module.exports = { default: afterPack, findProblems, readSecrets };

if (require.main === module) {
  afterPack({ appOutDir: path.resolve(process.argv[2]) }).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
