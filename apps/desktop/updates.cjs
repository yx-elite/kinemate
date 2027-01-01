const { app, autoUpdater: systemUpdater, ipcMain } = require("electron");
const { appendFileSync } = require("node:fs");
const path = require("node:path");

// How often a running app looks for a new version, besides once at the start.
const EVERY = 4 * 60 * 60 * 1000;

/**
 * Looks for a new version on GitHub Releases, downloads it quietly, and installs it when the app
 * quits. Once it is ready the page shows a notice, and "Restart" installs it at once. macOS takes
 * updates only for a signed app, so an unsigned one just writes why in updates.log.
 * `ours(url)` says whether a page asking for the restart is Kinemate's own, and `beforeInstall`
 * runs before the app quits to install. Gives back `look`, which begins to look, now and then every 4 hours,
 * and `install`, which installs the waiting version and opens it, or says false when none waits.
 */
function startUpdates({ window, ours, beforeInstall }) {
  let ready;
  // Loaded only once it looks, so it takes no time from the start.
  let autoUpdater;
  const install = () => {
    if (!ready) return false;
    // Not silent on Windows: the installer shows its own window while it works, and then opens the new version.
    // A quit with no restart installs silently and opens nothing: electron-updater does that one itself.
    autoUpdater.quitAndInstall(false, true);
    return true;
  };
  ipcMain.handle("update:ready", () => ready ?? null);
  ipcMain.handle("update:restart", async (event) => {
    if (!ready || !ours(event.senderFrame?.url ?? "")) return;
    await beforeInstall();
    install();
  });
  const look = () => {
    if (!app.isPackaged || autoUpdater) return;
    ({ autoUpdater } = require("electron-updater"));
    const logFile = path.join(app.getPath("logs"), "updates.log");
    const write = (level) => (message) => appendFileSync(logFile, `${new Date().toISOString()} ${level} ${message}\n`);
    autoUpdater.logger = { info: write("info"), warn: write("warn"), error: write("error"), debug: () => {} };
    // A test, or a person trying a build, can point the app at another folder of releases.
    if (process.env.KINEMATE_UPDATE_FEED) autoUpdater.setFeedURL({ provider: "generic", url: process.env.KINEMATE_UPDATE_FEED });

    const announce = (version) => {
      ready = version;
      // Downloading a newer one deletes the file of this one first. The next start finds the newer one.
      autoUpdater.autoDownload = false;
      autoUpdater.logger.info(`Version ${version} is ready to install.`);
      if (!window.isDestroyed()) window.webContents.send("update:ready", version);
    };
    // On macOS the system's own updater takes the file in after this, and only installs it at a quit
    // once it has. So the version is ready when the system says so.
    autoUpdater.on("update-downloaded", ({ version }) => {
      if (process.platform === "darwin") systemUpdater.once("update-downloaded", () => announce(version));
      else announce(version);
    });
    // Errors are written by the logger already. Without a listener here they would also be thrown.
    autoUpdater.on("error", () => {});
    const check = () => autoUpdater.checkForUpdates().catch(() => {});
    check();
    setInterval(check, EVERY).unref();
  };
  return { install, look };
}

module.exports = { startUpdates };
