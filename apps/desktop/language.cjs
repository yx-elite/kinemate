const path = require("node:path");
const { app, ipcMain, session } = require("electron");
const { bundle, savedSettings } = require("./app-files.cjs");
// The texts of the app's own windows, menu and messages: packages/words, with only the texts asked for here (build.mjs).
const { locale, localeFor, setLocale, spokenLanguages, t } = require(path.join(bundle, "words.cjs"));

/**
 * Sets the language of all the app says itself, by the same rule as its pages: the one you picked, else
 * the computer's first one that Kinemate speaks, else English. `onChange` runs when a page shows
 * another one later, because you changed it in Settings.
 */
function useLanguage(onChange) {
  const computer = app.getPreferredSystemLanguages();
  setLocale(localeFor(savedSettings()?.language, computer, spokenLanguages(process.env.KINEMATE_DRAFT_LANGUAGES === "1")));
  // By itself Electron tells a page only the computer's first language, which may be one Kinemate doesn't speak.
  const { defaultSession } = session;
  defaultSession.setUserAgent(defaultSession.getUserAgent(), computer.join(","));
  ipcMain.on("language", (_event, shown) => {
    if (typeof shown !== "string" || shown === locale()) return;
    setLocale(shown);
    onChange();
  });
}

module.exports = { locale, t, useLanguage };
