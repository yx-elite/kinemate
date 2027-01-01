const { BrowserWindow } = require("electron");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");

// How long quitting waits for the windows to close and for their last saves, all together. A page that hangs, or a save
// to a slow network drive, never keeps Kinemate open.
const WITHIN = 2_000;
// A page sends its last saves as it goes, and the first one may start a moment after its window is gone.
const QUIET_FOR = 150;

// The requests that change something, from when a window begins to close until the helper answered.
const onTheirWay = new Set();
let lastHeard = 0;

/**
 * Hears which saves `window` sends from the moment it begins to close, by its button or by `closeWindows`. Not before: each request
 * would take a way round through the app.
 */
function followLastSaves(window) {
  window.once("close", () => {
    lastHeard = Date.now();
    const { webRequest } = window.webContents.session;
    webRequest.onBeforeRequest(({ id, method }, goOn) => {
      if (method !== "GET") onTheirWay.add(id);
      lastHeard = Date.now();
      goOn({});
    });
    const over = ({ id }) => onTheirWay.delete(id) && (lastHeard = Date.now());
    webRequest.onCompleted(over);
    webRequest.onErrorOccurred(over);
  });
}

/** Closes every window and waits until the helper has answered their last saves, but never longer than WITHIN. The helper must still run. */
async function closeWindows() {
  const from = Date.now();
  const late = sleep(WITHIN);
  const windows = BrowserWindow.getAllWindows();
  const closed = windows.map((window) => once(window, "closed"));
  for (const window of windows) {
    // A page may ask to stay, such as while it makes a video. You asked to quit, so it goes.
    window.webContents.on("will-prevent-unload", (event) => event.preventDefault());
    window.close();
  }
  await Promise.race([Promise.all(closed), late]);
  for (const window of windows) if (!window.isDestroyed()) window.destroy();
  // Also with no window left: the one you closed has only just gone, and its save may not have started.
  lastHeard = Date.now();
  while (Date.now() - from < WITHIN && (onTheirWay.size > 0 || Date.now() - lastHeard < QUIET_FOR)) await sleep(20);
}

module.exports = { closeWindows, followLastSaves };
