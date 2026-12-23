const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const { createWriteStream, mkdirSync } = require("node:fs");
const { createServer } = require("node:net");
const path = require("node:path");
const { startUpdates } = require("./updates.cjs");
const { chromeOptions, connectWindow, firstSize, followWelcome, handleWindowButtons } = require("./window.cjs");

// Everything the app runs, built by pnpm build:web and pnpm build:python into .cache/bundle. The
// installed app carries the same folder in its resources.
const bundle = app.isPackaged ? path.join(process.resourcesPath, "bundle") : path.join(__dirname, ".cache", "bundle");
const server = path.join(bundle, "web", "apps", "web", "server.js");
const python = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
// The page remembers its layout per address, so the app keeps one port while it is free.
const PORTS = { first: 3210, last: 3229 };
// The first start on a new computer can be slow: a virus scanner checks every file once.
const START_WITHIN = 3 * 60 * 1000;
// The helper frees its locks within 3 s of being asked to quit. Past this it is ended by force,
// with every program it started.
const QUIT_WITHIN = 8_000;
let helper;
let window;

// Shown at once, so a slow first start never looks like nothing happened.
// On Windows the window has no frame of its own, so this page brings a minimise and a close button
// until the app's own top row takes over.
const STARTING_BUTTONS =
  process.platform === "darwin"
    ? ""
    : `<div style="position:fixed;top:0;right:0;display:flex;-webkit-app-region:no-drag">${[
        ["minimise", "&#x2013;"],
        ["close", "&#x2715;"],
      ]
        .map(([act, sign]) => `<button onclick="kinemateDesktop.window.${act}()" style="width:46px;height:40px;border:0;background:none;color:inherit;font:14px system-ui">${sign}</button>`)
        .join("")}</div>`;
const STARTING = `data:text/html;charset=utf-8,${encodeURIComponent(
  `<title>Kinemate</title><body style="margin:0;height:100vh;display:grid;place-items:center;font:15px system-ui;background:#101214;color:#c9ced6;-webkit-app-region:drag">${STARTING_BUTTONS}Starting Kinemate...</body>`,
)}`;

// The first free port from PORTS, else any free one.
async function freePort() {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const probe = createServer().once("error", () => resolve(undefined));
      probe.listen(port, "127.0.0.1", () => {
        const { port: free } = probe.address();
        probe.close(() => resolve(free));
      });
    });
  for (let port = PORTS.first; port <= PORTS.last; port++) if (await tryPort(port)) return port;
  return tryPort(0);
}

// The helper's words go to a log file, because an installed app has no terminal to show them.
function startHelper(port) {
  const logs = app.getPath("logs");
  mkdirSync(logs, { recursive: true });
  const logFile = path.join(logs, "helper.log");
  const log = createWriteStream(logFile, { flags: "w" });
  const child = spawn(process.execPath, [path.join(bundle, "helper.cjs"), server], {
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
    // The IPC channel asks it to quit, on Windows too, and tells it when the app is gone.
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true,
  });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return { child, logFile };
}

// Asks the helper to quit, and ends it with everything it started when it doesn't in time.
async function stopHelper(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  if (child.connected) child.send("quit");
  const late = new Promise((resolve) => setTimeout(() => resolve("late"), QUIT_WITHIN));
  if ((await Promise.race([exited, late])) !== "late") return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  else {
    // The helper starts its workers in process groups of their own, so they are found one by one,
    // while the tree still stands, and then ended together.
    for (const pid of [child.pid, ...programsUnder(child.pid)]) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // It ended on its own meanwhile.
      }
    }
  }
  await exited;
}

// Every program this one started, and the ones those started, on macOS and Linux.
function programsUnder(pid) {
  const children = spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map(Number);
  return children.flatMap((child) => [child, ...programsUnder(child)]);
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

// One Kinemate at a time: a second start brings the open window to the front instead.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  handleWindowButtons((event) => BrowserWindow.fromWebContents(event.sender));
  app.whenReady().then(open);
}

async function open() {
  window = new BrowserWindow({
    ...firstSize(),
    backgroundColor: "#101214",
    ...chromeOptions(),
    webPreferences: { preload: path.join(__dirname, "preload.cjs") },
  });
  connectWindow(window);
  followWelcome(window);
  window.loadURL(STARTING);
  const url = `http://127.0.0.1:${await freePort()}`;
  // A link that leaves Kinemate, such as "Report on GitHub", opens in the person's own browser,
  // where they are signed in, never in a Kinemate window.
  window.webContents.setWindowOpenHandler(({ url: link }) => {
    if (link.startsWith(url)) return { action: "allow" };
    if (/^https?:\/\//.test(link)) shell.openExternal(link);
    return { action: "deny" };
  });
  const { child, logFile } = startHelper(new URL(url).port);
  helper = child;
  // The helper stops first, so the installer finds none of the app's programs running.
  startUpdates({ window, ours: (page) => page.startsWith(url), beforeInstall: () => stopHelper(child) });
  try {
    await waitFor(url, child);
    window.loadURL(url);
  } catch (error) {
    dialog.showErrorBox("Kinemate could not start", `${error.message}\n\nWhat it said is in:\n${logFile}`);
    app.quit();
  }
}

// Closing the window quits the app. The app waits for the helper to quit first, so its locks are
// free and nothing it started is left running.
app.on("window-all-closed", () => app.quit());
let stopped = false;
app.on("before-quit", (event) => {
  if (stopped) return;
  event.preventDefault();
  stopHelper(helper).finally(() => {
    stopped = true;
    app.quit();
  });
});
