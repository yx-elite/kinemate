const { readFileSync } = require("node:fs");
const path = require("node:path");
const { app } = require("electron");

/**
 * Everything the app runs, built by pnpm build:web and pnpm build:python into .cache/bundle. The
 * installed app carries the same folder in its resources.
 */
const bundle = app.isPackaged ? path.join(process.resourcesPath, "bundle") : path.join(__dirname, ".cache", "bundle");

/** The format of the settings this app saves (`AppSettings` in @kinemate/schema). */
const SETTINGS_FORMAT = 1;

/** The choices saved on this computer, or nothing before the first one. */
function savedSettings() {
  const saved = readSettings("settings.json");
  // A newer Kinemate saved that one, and this one keeps its own beside it (`settings-store.ts` in @kinemate/workspace).
  return saved?.format > SETTINGS_FORMAT ? readSettings(`settings.format-${SETTINGS_FORMAT}.json`) : saved;
}

function readSettings(name) {
  // In the app's own folder (`settingsFolder` in @kinemate/workspace).
  const folder = process.env.KINEMATE_HOME || app.getPath("userData");
  try {
    return JSON.parse(readFileSync(path.join(folder, name), "utf8"));
  } catch {
    return undefined;
  }
}

module.exports = { bundle, savedSettings };
