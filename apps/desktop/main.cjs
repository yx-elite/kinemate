const { app, BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");

// The standalone web app, built with KINEMATE_DESKTOP=1 (pnpm build:web, see build.mjs).
const server = path.join(__dirname, "..", "web", ".next", "standalone", "apps", "web", "server.js");
// The private Python and the file shapes, built by pnpm build:python (see build-python.mjs).
const cache = path.join(__dirname, ".cache");
const python = path.join(cache, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
const port = 3210;
const url = `http://127.0.0.1:${port}`;
let helper;

// Ask the app every half second until it answers, for up to one minute.
async function waitFor(address) {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(address);
      return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Kinemate did not start");
}

app.whenReady().then(async () => {
  // Electron runs the helper as plain Node, so the person needs no Node of their own.
  // The programs the helper starts with "its own Node", such as the packer, inherit this too.
  helper = spawn(process.execPath, [server], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      KINEMATE_PYTHON: python,
      KINEMATE_SCHEMAS: path.join(cache, "schemas"),
    },
    stdio: "inherit",
  });
  await waitFor(url);
  new BrowserWindow({ width: 1400, height: 900 }).loadURL(url);
});

// Closing the window quits the app and stops the helper with it.
app.on("window-all-closed", () => app.quit());
app.on("quit", () => helper?.kill());
