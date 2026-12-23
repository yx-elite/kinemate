const { existsSync } = require("node:fs");
const path = require("node:path");
const { app, ipcMain, Menu, screen } = require("electron");

// The welcome page has a small window of its own, in the middle of the screen. The page's panel fills it (`welcome.css`).
const SMALL = { width: 1120, height: 740 };
const FULL = { width: 1400, height: 900 };

// The page draws the top row itself, in its own colours, with the tabs. On macOS the system's
// red, yellow and green buttons stay, centred on the 40 px row. On Windows the page draws its own
// minimise, maximise and close buttons, which ask through the channels below.
const MAC_BUTTONS = { x: 14, y: 14 };

/** The window options that hide the system's title bar. */
function chromeOptions() {
  if (process.platform === "darwin") return { titleBarStyle: "hidden", trafficLightPosition: MAC_BUTTONS };
  return { frame: false };
}

/**
 * The menu. Windows gets none: its bar would sit in the page's top row, and Kinemate needs nothing
 * in it. macOS shows its menu in the screen's top bar, where people expect it, and copy, paste and
 * quit only work through it, so a short one stays.
 */
function setMenu() {
  if (process.platform !== "darwin") return Menu.setApplicationMenu(null);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu", submenu: [{ role: "about" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }] },
      { role: "editMenu" },
      // No Close Window: Cmd+W closes the current tab, which the page handles.
      { label: "Window", submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "front" }] },
    ]),
  );
}

/** How big the window opens. On a new computer it is small from the start, because the welcome page comes first. */
function firstSize() {
  // settings.json is in the app's own folder (`settingsFolder` in @kinemate/workspace), and is there once a choice was saved.
  const folder = process.env.KINEMATE_HOME || app.getPath("userData");
  return existsSync(path.join(folder, "settings.json")) ? FULL : SMALL;
}

/** Keeps the window small while the welcome page shows, and lets it grow once you go into the app. A window you made fill the screen stays. */
function followWelcome(window) {
  let small;
  const follow = (_event, link) => {
    // "Starting Kinemate..." is a page of the app's own, before the first real one.
    if (!link.startsWith("http")) return;
    const welcome = new URL(link).pathname === "/welcome";
    if (welcome === small) return;
    const opened = small === undefined;
    small = welcome;
    if (!window.isMaximized() && !window.isFullScreen()) resize(window, welcome ? SMALL : FULL, !opened);
  };
  window.webContents.on("did-navigate", follow);
  window.webContents.on("did-navigate-in-page", follow);
}

/** Gives the window a size, in the middle of the screen it is on, never bigger than that screen. `glide` only shows on a Mac. */
function resize(window, size, glide) {
  const { workArea } = screen.getDisplayMatching(window.getBounds());
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  const [nowWide, nowHigh] = window.getSize();
  if (nowWide === width && nowHigh === height) return;
  window.setBounds({ x: Math.round(workArea.x + (workArea.width - width) / 2), y: Math.round(workArea.y + (workArea.height - height) / 2), width, height }, glide);
}

/** Lets the page move, size and close the window, and tells it when that changed. */
function connectWindow(window) {
  const tell = () => {
    if (!window.isDestroyed()) window.webContents.send("window:state", windowState(window));
  };
  for (const event of ["maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) window.on(event, tell);
}

/** Whether the window fills the screen, which changes the page's top row. */
function windowState(window) {
  return { maximised: window.isMaximized(), fullScreen: window.isFullScreen() };
}

/** The channels the page's window buttons use. They act on the window that asked. */
function handleWindowButtons(windowOf) {
  ipcMain.handle("window:state", (event) => windowState(windowOf(event)));
  ipcMain.handle("window:minimise", (event) => windowOf(event).minimize());
  ipcMain.handle("window:toggle-maximise", (event) => {
    const window = windowOf(event);
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
  });
  ipcMain.handle("window:close", (event) => windowOf(event).close());
}

app.whenReady().then(setMenu);

module.exports = { chromeOptions, connectWindow, firstSize, followWelcome, handleWindowButtons };
