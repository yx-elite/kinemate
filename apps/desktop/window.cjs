const { app, ipcMain, Menu, nativeTheme, screen } = require("electron");
const { savedSettings } = require("./app-files.cjs");
const { t } = require("./language.cjs");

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

const LINE = { type: "separator" };

/**
 * The menu. Windows gets none: its bar would sit in the page's top row, and Kinemate needs nothing
 * in it. macOS shows its menu in the screen's top bar, where people expect it, and copy, paste and
 * quit only work through it, so a short one stays. Electron names every item in English, so each has
 * a name of ours.
 */
function setMenu() {
  if (process.platform !== "darwin") return Menu.setApplicationMenu(null);
  const item = (role, label) => ({ role, label });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        role: "appMenu",
        submenu: [
          item("about", t("desktop.menu.about")),
          LINE,
          item("hide", t("desktop.menu.hide")),
          item("hideOthers", t("desktop.menu.hideOthers")),
          item("unhide", t("desktop.menu.showAll")),
          LINE,
          item("quit", t("desktop.menu.quit")),
        ],
      },
      {
        role: "editMenu",
        label: t("desktop.menu.edit"),
        submenu: [
          item("undo", t("desktop.menu.undo")),
          item("redo", t("desktop.menu.redo")),
          LINE,
          item("cut", t("desktop.menu.cut")),
          item("copy", t("desktop.menu.copy")),
          item("paste", t("desktop.menu.paste")),
          item("pasteAndMatchStyle", t("desktop.menu.pasteAsText")),
          item("delete", t("desktop.menu.delete")),
          item("selectAll", t("desktop.menu.selectAll")),
          LINE,
          {
            label: t("desktop.menu.substitutions"),
            submenu: [
              item("showSubstitutions", t("desktop.menu.showSubstitutions")),
              LINE,
              item("toggleSmartQuotes", t("desktop.menu.smartQuotes")),
              item("toggleSmartDashes", t("desktop.menu.smartDashes")),
              item("toggleTextReplacement", t("desktop.menu.textReplacement")),
            ],
          },
          { label: t("desktop.menu.speech"), submenu: [item("startSpeaking", t("desktop.menu.startSpeaking")), item("stopSpeaking", t("desktop.menu.stopSpeaking"))] },
        ],
      },
      // No Close Window: Cmd+W closes the current tab, which the page handles.
      { label: t("desktop.menu.window"), submenu: [item("minimize", t("desktop.menu.minimise")), item("zoom", t("desktop.menu.zoom")), LINE, item("front", t("desktop.menu.front"))] },
    ]),
  );
}

/** How big the window opens. On a new computer it is small from the start, because the welcome page comes first. */
const firstSize = () => (savedSettings() ? FULL : SMALL);

/** The theme you chose, "light" or "dark". */
function theme() {
  const chosen = savedSettings()?.theme;
  if (chosen === "light" || chosen === "dark") return chosen;
  return nativeTheme.shouldUseDarkColors ? "dark" : "light";
}

/** The colour of a window before its page is drawn: the page's own ground (`--km-bg`). */
const ground = () => (theme() === "dark" ? "#222428" : "#E6E8EC");

/** Keeps the window small while the welcome page shows, and lets it grow once you go into the app. A window you made fill the screen stays. */
function followWelcome(window) {
  let small;
  const follow = (_event, link) => {
    const welcome = new URL(link).pathname === "/welcome";
    if (welcome === small) return;
    const opened = small === undefined;
    small = welcome;
    if (!window.isMaximized() && !window.isFullScreen()) resize(window, welcome ? SMALL : FULL, !opened);
  };
  window.webContents.on("did-navigate", follow);
  window.webContents.on("did-navigate-in-page", follow);
}

/** The screen you look at: the one with the pointer, where you just opened the app. */
const screenInUse = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint());

/** Where a window of this size stands: in the middle of a screen, never bigger than that screen. */
function middleOf({ workArea }, size) {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  return { x: Math.round(workArea.x + (workArea.width - width) / 2), y: Math.round(workArea.y + (workArea.height - height) / 2), width, height };
}

/** Gives the window a size, in the middle of the screen it is on. `glide` only shows on a Mac. */
function resize(window, size, glide) {
  const bounds = middleOf(screen.getDisplayMatching(window.getBounds()), size);
  const [width, height] = window.getSize();
  if (width !== bounds.width || height !== bounds.height) window.setBounds(bounds, glide);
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

module.exports = { chromeOptions, connectWindow, firstSize, followWelcome, ground, handleWindowButtons, middleOf, screenInUse, setMenu, theme };
