// Checks on Windows that the window tells Windows where its buttons are: Windows 11 shows its layouts only over a
// button that answers "maximise". Run it with Electron once the bundle is built, so an update of Electron can't lose it unseen.
const { app, BrowserWindow, screen } = require("electron");
const path = require("node:path");
const { bundle } = require("./app-files.cjs");
const { chromeOptions } = require("./window.cjs");

// What Windows asks a window ("what is at this place?") and its answers.
const WM_NCHITTEST = 0x84;
const BUTTONS = { close: 20, maximise: 9, minimise: 8 };

app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 900, height: 500, ...chromeOptions() });
  await window.loadURL("data:text/html,<body style='margin:0'><div style='width:env(titlebar-area-width,0px)'>");
  const free = await window.webContents.executeJavaScript("document.querySelector('div').offsetWidth");
  const { x, y, width } = window.getContentBounds();
  const each = (width - free) / 3;
  const ask = require(path.join(bundle, "web", "node_modules", "koffi")).load("user32.dll").func("intptr_t __stdcall SendMessageW(intptr_t window, uint32_t message, uintptr_t w, intptr_t l)");
  const answers = Object.keys(BUTTONS).map((_, at) => {
    const place = screen.dipToScreenPoint({ x: Math.round(x + width - each * (at + 0.5)), y: y + 20 });
    return Number(ask(window.getNativeWindowHandle().readBigInt64LE(), WM_NCHITTEST, 0, (place.y << 16) | (place.x & 0xffff)));
  });
  const works = free > 0 && Object.values(BUTTONS).every((button, at) => answers[at] === button);
  console.log(`${works ? "Windows knows the window's buttons" : "Windows doesn't know the window's buttons"}: ${free} of ${width} px are the page's, and close, maximise and minimise answer ${answers.join(", ")}.`);
  app.exit(works ? 0 : 1);
});
