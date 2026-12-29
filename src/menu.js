/**
 * ============================================================================
 * RESPONSIBILITY:
 *   The window's menu bar: File, Edit, View, Window and Help.
 *   - Standard items (copy, full screen, minimize ...) are done by Electron.
 *   - Items that belong to a page ("Settings", "Data Catalog" ...) are sent to
 *     the page as a command on "app:menu-command". The page (DesktopMenu in the
 *     frontend) carries them out, so nothing reloads and running work goes on.
 *   - Those items are greyed out until the page says it is listening: on the
 *     sign-in page, and on a web version that doesn't know the menu yet.
 * ============================================================================
 */

const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require("electron");
const fs = require("fs");
const { getLogsDir } = require("./logger");
const { checkForUpdatesDirectly } = require("./updater");
const { restartBackendProcess } = require("./backend");
const { getMainWindow } = require("./mainWindow");

const SUPPORT_EMAIL = "support@orchastic.com";

/** Page commands that people reach with a shortcut the page already handles by itself. */
const SHOWN_ONLY = { registerAccelerator: false };

function sendCommand(command) {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send("app:menu-command", command);
}

function showMessage(options) {
  const win = getMainWindow();
  return win && !win.isDestroyed()
    ? dialog.showMessageBox(win, options)
    : dialog.showMessageBox(options);
}

async function checkForUpdates() {
  const result = await checkForUpdatesDirectly();
  let message;
  let detail;
  if (result.status === "dev") {
    message = "Updates are switched off in development mode.";
  } else if (result.status !== "ok") {
    message = "Couldn't check for updates.";
    detail = "Check your internet connection and try again.";
  } else if (result.updateAvailable) {
    message = `Version ${result.version} is available.`;
    detail = "It is being downloaded in the background. You'll be asked before anything is installed.";
  } else {
    message = "Orchastic is up to date.";
    detail = `You have version ${app.getVersion()}.`;
  }
  await showMessage({ type: "info", title: "Check for Updates", message, detail, buttons: ["OK"] });
}

async function openLogs() {
  const folder = getLogsDir(app.getPath("userData"));
  fs.mkdirSync(folder, { recursive: true });
  await shell.openPath(folder);
}

async function restartEngine() {
  const { response } = await showMessage({
    type: "warning",
    title: "Restart Engine",
    message: "Restart the Orchastic engine?",
    detail:
      "This helps when the app says the engine is offline. Scrapes, campaigns and downloads that are running now will stop.",
    buttons: ["Restart", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) return;
  const { success } = await restartBackendProcess();
  await showMessage({
    type: success ? "info" : "error",
    title: "Restart Engine",
    message: success ? "The engine is running again." : "The engine didn't start.",
    detail: success ? undefined : "Close Orchastic and open it again. If that doesn't help, send the log files to support.",
    buttons: ["OK"],
  });
}

function showAbout() {
  return showMessage({
    type: "info",
    title: "About Orchastic",
    message: `Orchastic ${app.getVersion()}`,
    detail: `Business, beautifully orchestrated.\n\nSupport: ${SUPPORT_EMAIL}`,
    buttons: ["OK"],
  });
}

/**
 * @param {boolean} pageReady - Whether the page carries out commands right now
 * @returns {Electron.MenuItemConstructorOptions[]}
 */
function menuTemplate(pageReady) {
  const command = (label, name, extra = {}) => ({
    label,
    enabled: pageReady,
    click: () => sendCommand(name),
    ...extra,
  });
  const page = (label, path, extra) => command(label, `go:${path}`, extra);
  const separator = { type: "separator" };

  return [
    {
      label: "&File",
      submenu: [
        page("New &Lead Scrape", "/scraper", { accelerator: "CmdOrCtrl+N" }),
        {
          label: "New &Product Research",
          enabled: pageReady,
          submenu: [
            page("Daraz", "/scraper/daraz"),
            page("E-Commerce Stores", "/scraper/ecommerce"),
            page("Price Comparison", "/scraper/cross-site"),
            page("Review Analysis", "/scraper/veracity"),
          ],
        },
        {
          label: "New &Campaign",
          enabled: pageReady,
          submenu: [
            page("WhatsApp", "/marketing?tab=whatsapp", { accelerator: "CmdOrCtrl+Shift+N" }),
            page("Email", "/marketing?tab=email"),
          ],
        },
        separator,
        page("Open &Data Catalog", "/catalog", { accelerator: "CmdOrCtrl+O" }),
        separator,
        command("&Settings", "settings", { accelerator: "CmdOrCtrl+,", ...SHOWN_ONLY }),
        command("L&icense", "license"),
        command("&Buy Credits", "credits"),
        separator,
        command("Sign &Out", "sign-out"),
        { role: "quit", label: "E&xit" },
      ],
    },
    {
      label: "&Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        separator,
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle", label: "Paste as Plain Text" },
        { role: "delete" },
        separator,
        { role: "selectAll" },
        separator,
        command("&Find a Screen or Action", "search", { accelerator: "CmdOrCtrl+K", ...SHOWN_ONLY }),
      ],
    },
    {
      label: "&View",
      submenu: [
        page("&Dashboard", "/dashboard", { accelerator: "CmdOrCtrl+1" }),
        page("Data &Catalog", "/catalog", { accelerator: "CmdOrCtrl+2" }),
        page("Ca&mpaigns", "/marketing?tab=dashboard", { accelerator: "CmdOrCtrl+3" }),
        page("&WhatsApp Session", "/sessions", { accelerator: "CmdOrCtrl+4" }),
        separator,
        command("&Running Tasks", "tasks", { accelerator: "CmdOrCtrl+J" }),
        command("Local &AI Models", "models"),
        separator,
        command("Show or Hide &Sidebar", "sidebar", { accelerator: "CmdOrCtrl+B", ...SHOWN_ONLY }),
        command("Switch &Language (English / বাংলা)", "language"),
        separator,
        command("Zoom &In", "zoom-in", { accelerator: "CmdOrCtrl+Plus", ...SHOWN_ONLY }),
        command("Zoom &Out", "zoom-out", { accelerator: "CmdOrCtrl+-", ...SHOWN_ONLY }),
        command("Actual Si&ze", "zoom-reset", { accelerator: "CmdOrCtrl+0", ...SHOWN_ONLY }),
        separator,
        { role: "reload", label: "Re&load Page" },
        { role: "togglefullscreen", label: "&Full Screen" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
      ],
    },
    {
      label: "&Window",
      submenu: [
        { role: "minimize" },
        {
          label: "Ma&ximize or Restore",
          click: () => {
            const win = getMainWindow();
            if (win) win.isMaximized() ? win.unmaximize() : win.maximize();
          },
        },
        {
          label: "Always on &Top",
          type: "checkbox",
          checked: Boolean(getMainWindow()?.isAlwaysOnTop()),
          click: (item) => getMainWindow()?.setAlwaysOnTop(item.checked),
        },
        separator,
        // Without the usual Ctrl+W: closing the window ends the app and everything that is running
        { label: "&Close", click: () => getMainWindow()?.close() },
      ],
    },
    {
      label: "&Help",
      submenu: [
        page("&Tutorials", "/tutorial", { accelerator: "F1" }),
        command("Product T&our", "tour"),
        separator,
        { label: "Check for &Updates", click: () => void checkForUpdates() },
        separator,
        { label: "Open &Log Folder", click: () => void openLogs() },
        { label: "&Restart Engine", click: () => void restartEngine() },
        { label: "&Email Support", click: () => void shell.openExternal(`mailto:${SUPPORT_EMAIL}`) },
        separator,
        { label: "&About Orchastic", click: () => void showAbout() },
      ],
    },
  ];
}

let shownReady = null;

function showMenu(pageReady) {
  if (pageReady === shownReady) return;
  shownReady = pageReady;
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(pageReady)));
}

/** Call once Electron is ready. */
function setupMenu() {
  showMenu(false);
  ipcMain.on("app:menu-listening", (event, listening) => {
    // The splash and pop-up windows have no say in this
    if (BrowserWindow.fromWebContents(event.sender) === getMainWindow()) showMenu(Boolean(listening));
  });
  app.on("web-contents-created", (_event, contents) => {
    // A new or reloaded page has to report again
    contents.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument && contents === getMainWindow()?.webContents) showMenu(false);
    });
  });
}

module.exports = { menuTemplate, setupMenu };
