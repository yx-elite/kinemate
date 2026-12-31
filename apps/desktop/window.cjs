const { ipcMain, Menu, nativeTheme, screen, systemPreferences } = require("electron");
const { savedSettings } = require("./app-files.cjs");
const { t } = require("./language.cjs");

// The welcome page has a small window of its own, in the middle of the screen. The page's panel fills it (`welcome.css`).
const SMALL = { width: 1120, height: 740 };
const FULL = { width: 1400, height: 900 };

// The page draws the top row itself, in its own colours, with the tabs. The system's own buttons stay:
// on macOS the red, yellow and green ones, centred on the 40 px row. On Windows minimise, maximise and
// close, as high as the row (`--desktop-row`), so Windows 11 knows maximise and shows its layouts there.
const MAC_BUTTONS = { x: 14, y: 14 };
const ROW = 40;

// The page's ground (`--km-bg`) and its words (`--km-ink`), for what stands there before or beside the page.
const COLOURS = { light: { ground: "#E6E8EC", ink: "#0B0B0C" }, dark: { ground: "#222428", ink: "#F5F5F4" } };

/** The window options that hide the system's title bar and keep its buttons. */
function chromeOptions() {
  if (process.platform === "darwin") return { titleBarStyle: "hidden", trafficLightPosition: MAC_BUTTONS };
  // Nothing behind the buttons, so the page shows through: its ground is right on every page, also dimmed behind a dialog.
  return { titleBarStyle: "hidden", titleBarOverlay: { color: "#00000000", symbolColor: symbolColour(theme()), height: ROW } };
}

/** The colour of the signs on Windows' buttons: the page's own words, or the system's when you chose a contrast theme. */
const symbolColour = (look) => (nativeTheme.inForcedColorsMode ? systemPreferences.getColor("window-text") : COLOURS[look].ink);

/**
 * On Windows the buttons follow the page's theme at once. All that Windows draws does, as the fill of a button
 * under the pointer comes from there: on Windows' own theme it could not be seen on a page of the other one.
 */
function followTheme(window) {
  if (process.platform === "darwin") return;
  const recolour = () => window.isDestroyed() || window.setTitleBarOverlay({ symbolColor: symbolColour(nativeTheme.shouldUseDarkColors ? "dark" : "light") });
  nativeTheme.themeSource = chosenTheme();
  nativeTheme.on("updated", recolour);
  ipcMain.on("theme", (_event, shown) => (nativeTheme.themeSource = shown));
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

/** The theme you chose, "light", "dark" or "system". */
function chosenTheme() {
  const chosen = savedSettings()?.theme;
  return chosen === "light" || chosen === "dark" ? chosen : "system";
}

/** How it looks, "light" or "dark". */
function theme() {
  const chosen = chosenTheme();
  if (chosen !== "system") return chosen;
  return nativeTheme.shouldUseDarkColors ? "dark" : "light";
}

/** The colour of a window before its page is drawn. */
const ground = () => COLOURS[theme()].ground;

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

/** Tells the page when the window goes full screen or comes back. */
function connectWindow(window) {
  const tell = () => {
    if (!window.isDestroyed()) window.webContents.send("window:state", windowState(window));
  };
  for (const event of ["enter-full-screen", "leave-full-screen"]) window.on(event, tell);
}

/** Whether the window is full screen, where a Mac hides its buttons and the page's row takes their room. */
function windowState(window) {
  return { fullScreen: window.isFullScreen() };
}

/** Answers a page that asks how its window stands. */
function answerWindowState(windowOf) {
  ipcMain.handle("window:state", (event) => windowState(windowOf(event)));
}

module.exports = { answerWindowState, chromeOptions, connectWindow, firstSize, followTheme, followWelcome, ground, middleOf, screenInUse, setMenu, theme };
