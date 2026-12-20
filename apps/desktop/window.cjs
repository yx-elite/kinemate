const { app, ipcMain, Menu } = require("electron");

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

module.exports = { chromeOptions, connectWindow, handleWindowButtons };
