const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const { createWriteStream, mkdirSync } = require("node:fs");
const { once } = require("node:events");
const { connect, createServer } = require("node:net");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const { bundle } = require("./app-files.cjs");
const { followFields } = require("./field-menu.cjs");
const { loadOnce } = require("./first-load.cjs");
const { t, useLanguage } = require("./language.cjs");
const { closeWindows, followLastSaves } = require("./last-saves.cjs");
const { openStart } = require("./start.cjs");
const { startUpdates } = require("./updates.cjs");
const { answerWindowState, chromeOptions, connectWindow, firstSize, followTheme, followWelcome, ground, middleOf, screenInUse, setMenu } = require("./window.cjs");

const server = path.join(bundle, "web", "apps", "web", "server.js");
const python = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
// The page remembers its layout per address, so the app keeps one port while it is free.
const PORTS = { first: 3210, last: 3229 };
// The first start on a new computer can be slow: a virus scanner checks every file once.
const START_WITHIN = 3 * 60 * 1000;
// The helper frees its locks within 3 s of being asked to quit. Past this it is ended by force,
// with every program it started.
const QUIT_WITHIN = 8_000;
// How long the box about a helper that stopped waits for the end of its log.
const LOGGED_WITHIN = 1_000;
// A start this slow looks for a new version before its page shows: a version that can't start may be mended by the next.
const LOOK_WITHIN = 10_000;
// The timer of that look. It ends when the app quits, never when a start fails: its message may stay up, and the next version may mend it.
let slow;
let helper;
// The app itself stops the helper, to quit or for an update.
let stopping = false;
// The app's own window has taken over from the start screen.
let opened = false;
let quitting = false;
// Stops the first load of the geometry code, while it goes on.
let stopFirstLoad = async () => {};
// You opened Kinemate again while it was still quitting.
let openAgain = false;
// Quits, installs the version that waits and opens it. False when none waits.
let installUpdate = () => false;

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
      // Only an installed app is a released version. One started from the code isn't.
      ...(app.isPackaged && { KINEMATE_APP_VERSION: app.getVersion() }),
    },
    // The IPC channel asks it to quit, on Windows too, and tells it when the app is gone.
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true,
  });
  // The file ends with the helper: the first output to end would shut it for the other one too.
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  child.once("close", () => log.end());
  return { child, logFile, logged: new Promise((resolve) => log.once("finish", resolve)) };
}

// A program ended by a signal has no exit code.
const hasEnded = (child) => child.exitCode !== null || child.signalCode !== null;

// Asks the helper to quit, and ends it with everything it started when it doesn't in time.
async function stopHelper(child) {
  stopping = true;
  if (!child || hasEnded(child)) return;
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

// Knocks at the helper's port until it opens, or until the helper has ended. Fails when it takes too long.
async function waitFor(port, child) {
  const until = Date.now() + START_WITHIN;
  while (Date.now() < until) {
    if (hasEnded(child)) return;
    const knock = connect(port, "127.0.0.1");
    const open = await once(knock, "connect").then(
      () => true,
      () => false,
    );
    knock.destroy();
    if (open) return;
    await sleep(50);
  }
  throw new Error(t("desktop.failed.late"));
}

// Windows often gives an app the slow chip of a laptop with two, so Kinemate asks for the fast one. Chromium reads this only
// before Electron is ready, and ignores it on a computer with one chip or none.
if (process.platform === "win32") app.commandLine.appendSwitch("force_high_performance_gpu");

// One Kinemate at a time: a second start brings the open window to the front instead. One that is
// quitting has no window left, so Kinemate opens anew once it is gone.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    openAgain = quitting;
    // While Kinemate starts, that is the start screen.
    const front = BrowserWindow.getAllWindows().find((one) => one.isVisible() || one.isMinimized());
    if (front?.isMinimized()) front.restore();
    front?.focus();
  });
  // A Mac starts no second Kinemate: a click in the Dock or the Finder comes here.
  app.on("activate", () => (openAgain = quitting));
  answerWindowState((event) => BrowserWindow.fromWebContents(event.sender));
  // The helper starts while Electron still gets ready: the two take their time side by side.
  const launched = launch();
  app.whenReady().then(() => quitting || open(launched));
}

// Starts the helper at its port, and says why Kinemate quits when it stops by itself, now or later: without it no
// page works. Gives nothing when you quit first.
async function launch() {
  const port = await freePort();
  if (quitting) return undefined;
  const { child, logFile, logged } = startHelper(port);
  helper = child;
  const giveUp = (title, why) => {
    dialog.showErrorBox(title, `${why}\n\n${t("desktop.failed.log")}\n${logFile}`);
    app.quit();
  };
  child.once("exit", async (code, signal) => {
    // Its last words may still be on their way to the log, and nothing moves while the box shows. Not
    // for long: a program it left behind can hold its outputs open.
    await Promise.race([logged, sleep(LOGGED_WITHIN)]);
    // It may stop before Electron is ready, and the box needs the language, which `open` sets first.
    await app.whenReady();
    if (stopping) return;
    // As text: a number gets commas, and Windows' long codes are looked up without them.
    giveUp(t(opened ? "desktop.failed.gone" : "desktop.failed.title"), signal ? t("desktop.failed.signal", { signal }) : t("desktop.failed.stopped", { code: String(code) }));
  });
  return { port, child, giveUp };
}

async function open(launched) {
  useLanguage(setMenu);
  setMenu();
  // You see the start screen at once, so a slow first start never looks like nothing happened.
  const display = screenInUse();
  const start = openStart({ display, onClosed: () => app.quit() });
  start.step("engine");
  const window = new BrowserWindow({
    ...middleOf(display, firstSize()),
    show: false,
    backgroundColor: ground(),
    ...chromeOptions(),
    webPreferences: { preload: path.join(__dirname, "preload.cjs") },
  });
  connectWindow(window);
  followTheme(window);
  followWelcome(window);
  followFields(window);
  followLastSaves(window);
  const begun = await launched;
  // You quit before Electron was ready.
  if (!begun || quitting) return;
  const { port, child, giveUp } = begun;
  const url = `http://127.0.0.1:${port}`;
  const ours = (page) => URL.canParse(page) && new URL(page).origin === url;
  const openOutside = (link) => /^https?:\/\//.test(link) && shell.openExternal(link);
  // Kinemate has one window. A link of its own that asks for another one, such as with a ⌘-click, opens
  // in this one, a module in its tab. A link that leaves Kinemate, such as "Report on GitHub", opens in
  // the person's own browser, where they are signed in.
  window.webContents.setWindowOpenHandler(({ url: link }) => {
    if (ours(link)) window.loadURL(link);
    else openOutside(link);
    return { action: "deny" };
  });
  // And its window only ever shows Kinemate: another site there would reach the app's bridge (`preload.cjs`).
  window.webContents.on("will-navigate", (event) => {
    if (ours(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  });
  // The helper stops first, so the installer finds none of the app's programs running.
  const updates = startUpdates({ window, ours, beforeInstall: goDown });
  installUpdate = updates.install;
  slow = setTimeout(updates.look, LOOK_WITHIN);
  try {
    await waitFor(port, child);
    if (hasEnded(child)) return;
    start.step("workspaces");
    window.webContents.once("did-navigate", () => start.step("page"));
    const drawn = once(window, "ready-to-show");
    // A page that loaded shows, even when the system never says it was drawn.
    await Promise.race([drawn, window.loadURL(url).then(() => sleep(1000))]);
    start.handOver(window);
    opened = true;
    clearTimeout(slow);
    updates.look();
    if (!stopping) stopFirstLoad = loadOnce(python);
  } catch (error) {
    // You closed the start screen, or quit, while Kinemate started.
    if (quitting || hasEnded(child)) return;
    giveUp(t("desktop.failed.title"), error.message);
  }
}

// Closes the windows, lets their last saves arrive and then stops the helper, so its locks are free and nothing it
// started is left running. Once only, however often you ask.
let down;
let isDown = false;
function goDown() {
  stopping = true;
  // Whatever goes wrong with the load, Kinemate still quits and installs its update.
  const loadGone = stopFirstLoad().catch(() => {});
  down ??= closeWindows()
    .finally(() => stopHelper(helper))
    .finally(() => loadGone)
    .finally(() => (isDown = true));
  return down;
}

// Closing the window quits the app.
app.on("window-all-closed", () => down || app.quit());
app.on("before-quit", (event) => {
  clearTimeout(slow);
  if (isDown) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  goDown().finally(() => {
    // A version that waits takes this one's place as it quits, so then the new one opens.
    if (openAgain && installUpdate()) return;
    if (openAgain) app.relaunch();
    app.quit();
  });
});
