const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

/** Loads src/menu.js with a stand-in for Electron and the modules that start things. */
function load() {
  const sent = [];
  const shown = [];
  const handlers = {};
  const page = { on() {}, send: (channel, command) => sent.push([channel, command]) };
  const win = { isDestroyed: () => false, isAlwaysOnTop: () => false, webContents: page };
  const electron = {
    app: { isPackaged: true, getVersion: () => "2.4.0", getPath: () => "", on() {} },
    BrowserWindow: { fromWebContents: (contents) => (contents === page ? win : null) },
    ipcMain: { on: (channel, handler) => (handlers[channel] = handler) },
    Menu: { buildFromTemplate: (template) => template, setApplicationMenu: (menu) => shown.push(menu) },
    dialog: {},
    shell: {},
  };
  const stubs = { electron, "./logger": {}, "./updater": {}, "./backend": {}, "./mainWindow": { getMainWindow: () => win } };
  const original = Module._load;
  Module._load = function (name, ...rest) {
    return stubs[name] ?? original.call(this, name, ...rest);
  };
  try {
    delete require.cache[require.resolve("../src/menu")];
    return { ...require("../src/menu"), sent, shown, handlers, page };
  } finally {
    Module._load = original;
  }
}

const flat = (items) => items.flatMap((item) => (Array.isArray(item.submenu) ? [item, ...flat(item.submenu)] : [item]));
const named = (menu, text) => flat(menu).find((item) => (item.label ?? "").replace("&", "").startsWith(text));

test("The menu bar has File, Edit, View, Window and Help", () => {
  const menu = load().menuTemplate(true);
  assert.deepEqual(menu.map((m) => m.label.replace("&", "")), ["File", "Edit", "View", "Window", "Help"]);
  assert.ok(menu.every((m) => m.submenu.length > 3));
});

test("No shortcut is used twice, and Ctrl+W doesn't end running work", () => {
  const keys = flat(load().menuTemplate(true)).map((item) => item.accelerator).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, keys.join(" "));
  assert.ok(!keys.includes("CmdOrCtrl+W"));
  assert.ok(!flat(load().menuTemplate(true)).some((item) => item.role === "close"));
});

test("Shortcuts the page handles itself are only shown, so they don't run twice", () => {
  const menu = load().menuTemplate(true);
  for (const key of ["K", ",", "B", "Plus", "-", "0"]) {
    const item = flat(menu).find((i) => i.accelerator === `CmdOrCtrl+${key}`);
    assert.equal(item.registerAccelerator, false, key);
  }
});

test("Page items are off until the page listens, and send their command", () => {
  const { setupMenu, shown, handlers, page, sent } = load();
  setupMenu();
  assert.equal(named(shown.at(-1), "Settings").enabled, false);
  assert.notEqual(named(shown.at(-1), "About").enabled, false);

  handlers["app:menu-listening"]({ sender: {} }, true); // another window
  assert.equal(shown.length, 1);
  handlers["app:menu-listening"]({ sender: page }, true);
  assert.equal(named(shown.at(-1), "Settings").enabled, true);

  named(shown.at(-1), "Running Tasks").click();
  named(shown.at(-1), "Daraz").click();
  assert.deepEqual(sent, [["app:menu-command", "tasks"], ["app:menu-command", "go:/scraper/daraz"]]);

  handlers["app:menu-listening"]({ sender: page }, false);
  assert.equal(named(shown.at(-1), "Settings").enabled, false);
});

test("The page knows every command of the menu", (t) => {
  const handler = path.resolve(__dirname, "../../datakarkhana-frontend/src/components/layout/desktop-menu.tsx");
  if (!fs.existsSync(handler)) return t.skip("the frontend is not next to this folder");
  const source = fs.readFileSync(handler, "utf8");
  const { menuTemplate, sent } = load();
  flat(menuTemplate(true)).filter((i) => i.enabled && i.click).forEach((i) => i.click());
  for (const [, command] of sent) {
    if (command.startsWith("go:")) {
      const route = command.slice(3).split("?")[0];
      const file = path.resolve(path.dirname(handler), `../../app/(dashboard)${route}/page.tsx`);
      assert.ok(fs.existsSync(file), `${route} has no page`);
    } else {
      assert.match(source, new RegExp(`(^|\\s)"?${command}"?:`, "m"), command);
    }
  }
  assert.ok(sent.length > 15);
});
