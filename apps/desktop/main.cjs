const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const { createWriteStream, mkdirSync } = require("node:fs");
const path = require("node:path");

// Everything the app runs, built by pnpm build:web and pnpm build:python into .cache/bundle. The
// installed app carries the same folder in its resources.
const bundle = app.isPackaged ? path.join(process.resourcesPath, "bundle") : path.join(__dirname, ".cache", "bundle");
const server = path.join(bundle, "web", "apps", "web", "server.js");
const python = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
const port = 3210;
const url = `http://127.0.0.1:${port}`;
// The first start on a new computer can be slow: a virus scanner checks every file once.
const START_WITHIN = 3 * 60 * 1000;
let helper;

// Shown at once, so a slow first start never looks like nothing happened.
const STARTING = `data:text/html;charset=utf-8,${encodeURIComponent(
  `<title>Kinemate</title><body style="margin:0;height:100vh;display:grid;place-items:center;font:15px system-ui;background:#101214;color:#c9ced6">Starting Kinemate...</body>`,
)}`;

// The helper's words go to a log file, because an installed app has no terminal to show them.
function startHelper() {
  const logs = app.getPath("logs");
  mkdirSync(logs, { recursive: true });
  const logFile = path.join(logs, "helper.log");
  const log = createWriteStream(logFile, { flags: "w" });
  const child = spawn(process.execPath, [server], {
    // Electron runs the helper as plain Node, so the person needs no Node of their own.
    // The programs the helper starts with "its own Node", such as the packer, inherit this too.
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      KINEMATE_PYTHON: python,
      KINEMATE_PACKER: path.join(bundle, "pack.mjs"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return { child, logFile };
}

// Ask the helper every half second until it answers. Fails when it stops or takes too long.
async function waitFor(address, child) {
  const until = Date.now() + START_WITHIN;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`The helper stopped (exit code ${child.exitCode}).`);
    try {
      await fetch(address);
      return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The helper did not answer within 3 minutes.");
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 1400, height: 900, backgroundColor: "#101214" });
  window.loadURL(STARTING);
  // A link that leaves Kinemate, such as "Report on GitHub", opens in the person's own browser,
  // where they are signed in, never in a Kinemate window.
  window.webContents.setWindowOpenHandler(({ url: link }) => {
    if (link.startsWith(url)) return { action: "allow" };
    if (/^https?:\/\//.test(link)) shell.openExternal(link);
    return { action: "deny" };
  });
  const { child, logFile } = startHelper();
  helper = child;
  try {
    await waitFor(url, child);
    window.loadURL(url);
  } catch (error) {
    dialog.showErrorBox("Kinemate could not start", `${error.message}\n\nWhat it said is in:\n${logFile}`);
    app.quit();
  }
});

// Closing the window quits the app and stops the helper with it.
app.on("window-all-closed", () => app.quit());
app.on("quit", () => helper?.kill());
