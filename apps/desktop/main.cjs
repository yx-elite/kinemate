const { app, BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");

// Everything the app runs, built by pnpm build:web and pnpm build:python into .cache/bundle. The
// installed app carries the same folder in its resources.
const bundle = app.isPackaged ? path.join(process.resourcesPath, "bundle") : path.join(__dirname, ".cache", "bundle");
const server = path.join(bundle, "web", "apps", "web", "server.js");
const python = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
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
      KINEMATE_PACKER: path.join(bundle, "pack.mjs"),
    },
    stdio: "inherit",
  });
  await waitFor(url);
  new BrowserWindow({ width: 1400, height: 900 }).loadURL(url);
});

// Closing the window quits the app and stops the helper with it.
app.on("window-all-closed", () => app.quit());
app.on("quit", () => helper?.kill());
