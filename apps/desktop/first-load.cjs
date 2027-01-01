const { app } = require("electron");
const { spawn } = require("node:child_process");
const { closeSync, existsSync, openSync, readFileSync, writeFileSync, writeSync } = require("node:fs");
const { constants, setPriority } = require("node:os");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");

// All the code that an import runs (see `JOBS` of the worker).
const LOAD = "import kinemate_worker.scan, kinemate_worker.process, kinemate_worker.pieces";
// How long quitting waits for it to be gone: Windows can't replace the files of a program that still runs.
const GONE_WITHIN = 1_000;
// The version whose code this computer has loaded.
const noteFile = () => path.join(app.getPath("userData"), "first-load.json");

function loadedVersion() {
  try {
    return JSON.parse(readFileSync(noteFile(), "utf8")).version;
  } catch {
    return undefined;
  }
}

/** The log, or nothing where it can't be opened: the load does its work all the same. */
function openLog() {
  try {
    return openSync(path.join(app.getPath("logs"), "first-load.log"), "w");
  } catch {
    return undefined;
  }
}

/**
 * Loads the geometry code once for each installed version, in the background, and ends. macOS checks a new library before it
 * loads the first time, which takes 10 to 50 seconds for this one, and a virus scanner may do much the same. So that is over before
 * you import a file. An import meanwhile shares the check, so it never waits longer. Why it failed is in first-load.log: the
 * import itself says so to you. Gives back what stops it and waits until it is gone. It then comes again at the next start.
 */
function loadOnce(python) {
  if (!app.isPackaged || !existsSync(python) || loadedVersion() === app.getVersion()) return async () => {};
  const log = openLog();
  const ended = (how) => {
    if (log === undefined) return;
    try {
      if (how) writeSync(log, `${how}\n`);
      closeSync(log);
    } catch {
      // The disk is full.
    }
  };
  let child;
  try {
    child = spawn(python, ["-I", "-c", LOAD], { stdio: ["ignore", "ignore", log ?? "ignore"], windowsHide: true });
  } catch (error) {
    // Windows throws at once for a program it can't read. Kinemate itself opens all the same.
    ended(error.message);
    return async () => {};
  }
  let failed;
  child.on("error", (error) => (failed = error.message));
  // Not `once` of node:events: it fails at the first "error", and a system that refuses to start Python says that first.
  const gone = new Promise((done) => child.once("close", (...how) => done(how))).then(([code, signal]) => {
    ended(failed ?? (signal ? `Ended by ${signal}.` : code !== 0 && `Ended with code ${code}.`));
    // The app stopped it half way. A load that crashed would only crash again.
    if (child.killed) return;
    try {
      writeFileSync(noteFile(), JSON.stringify({ version: app.getVersion() }));
    } catch {
      // It only comes again at the next start.
    }
  });
  try {
    setPriority(child.pid, constants.priority.PRIORITY_LOW);
  } catch {
    // It has ended already, or never started.
  }
  return async () => {
    child.kill("SIGKILL");
    await Promise.race([gone, sleep(GONE_WITHIN)]);
  };
}

module.exports = { loadOnce };
