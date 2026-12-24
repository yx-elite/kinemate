const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow } = require("electron");
const { locale, t } = require("./language.cjs");
const { ground, middleOf, theme } = require("./window.cjs");
const whatsNew = require("./whats-new.json");

// The start screen takes this much of a screen's width, but never less or more than these.
const SHARE = 0.4;
const WIDTHS = { least: 680, most: 960 };
const SHAPE = 5 / 3;
// What Kinemate does as it starts, and how many milliseconds each step takes until this computer knows better.
const STEPS = [
  { name: "engine", takes: 1200 },
  { name: "workspaces", takes: 700 },
  { name: "page", takes: 400 },
];
// However much is new, the news keeps to these lines, and the rest is counted under them.
const LINES = 4;
// How long the full bar shows, and how long the start screen then takes to fade out over the app.
const FULL_FOR = 140;
const FADE = 200;

/** The news of a version, and how much there is besides. 0.1.2 shows the news of 0.1, so a small fix needs none of its own. */
function newsOf(version) {
  const lines = whatsNew[version.split(".").slice(0, 2).join(".")] ?? [];
  const more = lines.length - LINES;
  return { title: t("desktop.start.news"), lines: lines.slice(0, LINES).map((line) => t(`desktop.news.${line}`)), more: more > 0 ? t("desktop.start.more", { count: more }) : null };
}

// How long each step took at the last start, so the bar runs evenly on this computer.
const timesFile = () => path.join(app.getPath("userData"), "start-times.json");
function lastTimes() {
  try {
    return JSON.parse(readFileSync(timesFile(), "utf8"));
  } catch {
    return {};
  }
}

/** How big the start screen is on a screen: small on a laptop, and bigger on a big monitor. */
function sizeOn({ workArea }) {
  const width = Math.round(Math.min(Math.max(workArea.width * SHARE, WIDTHS.least), WIDTHS.most));
  return { width, height: Math.round(width / SHAPE) };
}

/**
 * The start screen: a small window in the middle of `display` that you see at once, until the first page is drawn. `step` says which
 * step begins. `handOver` shows the app's own window and fades this one out over it.
 * `onClosed` runs when you close it before that.
 */
function openStart({ display, onClosed }) {
  const screen = new BrowserWindow({
    ...middleOf(display, sizeOn(display)),
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: ground(),
  });
  screen.once("closed", onClosed);
  screen.once("ready-to-show", () => screen.show());
  const times = lastTimes();
  const version = app.getVersion();
  const show = {
    language: locale(),
    theme: theme(),
    version,
    licence: t("desktop.start.licence"),
    news: newsOf(version),
    steps: STEPS.map(({ name, takes }) => ({ name, words: t(`desktop.start.${name}`), takes: times[name] || takes })),
    slow: t("desktop.start.slow"),
  };
  const drawn = screen.loadFile(path.join(__dirname, "start", "start.html"), { query: { show: JSON.stringify(show) } });
  // You may have closed it meanwhile.
  const tell = (call) => drawn.then(() => screen.webContents.executeJavaScript(call)).catch(() => {});

  const took = {};
  let now;
  const endStep = () => now && (took[now.name] = Date.now() - now.since);
  return {
    step(name) {
      endStep();
      now = { name, since: Date.now() };
      tell(`step(${JSON.stringify(name)})`);
    },
    handOver(window) {
      endStep();
      try {
        writeFileSync(timesFile(), JSON.stringify(took));
      } catch {
        // The next bar only runs less evenly.
      }
      screen.off("closed", onClosed);
      tell("finish()");
      window.show();
      screen.moveTop();
      const from = Date.now() + FULL_FOR;
      const fade = setInterval(() => {
        const left = 1 - Math.max(0, Date.now() - from) / FADE;
        if (left > 0 && !screen.isDestroyed()) return screen.setOpacity(left);
        clearInterval(fade);
        if (!screen.isDestroyed()) screen.destroy();
      }, 16);
    },
  };
}

module.exports = { openStart };
