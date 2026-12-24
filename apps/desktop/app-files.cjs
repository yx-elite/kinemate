const { readFileSync } = require("node:fs");
const path = require("node:path");
const { app } = require("electron");

/**
 * Everything the app runs, built by pnpm build:web and pnpm build:python into .cache/bundle. The
 * installed app carries the same folder in its resources.
 */
const bundle = app.isPackaged ? path.join(process.resourcesPath, "bundle") : path.join(__dirname, ".cache", "bundle");

/** The choices saved on this computer, or nothing before the first one. */
function savedSettings() {
  // settings.json is in the app's own folder (`settingsFolder` in @kinemate/workspace).
  const folder = process.env.KINEMATE_HOME || app.getPath("userData");
  try {
    return JSON.parse(readFileSync(path.join(folder, "settings.json"), "utf8"));
  } catch {
    return undefined;
  }
}

module.exports = { bundle, savedSettings };
