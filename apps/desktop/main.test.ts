import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { uiColors } from "../../packages/design/src/tokens.ts";
import { openApp } from "./test/stand-in-electron.ts";

// A test starts a real program as the helper, which takes a moment on a slow computer.
vi.setConfig({ testTimeout: 30_000 });
const SYSTEM = process.platform;
afterEach(() => {
  Object.defineProperty(process, "platform", { value: SYSTEM });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Object.defineProperty(process, "platform", { value: SYSTEM });
});

/** A helper that answers, and takes `ms` to quit when the app asks it to. */
const answers = (ms = 0) => `
  require("node:http").createServer((_, answer) => answer.end("ok")).listen(process.env.PORT, "127.0.0.1");
  process.on("message", () => setTimeout(() => process.exit(0), ${ms}));
`;
/** A helper that never gets ready. */
const SILENT = "setInterval(() => {}, 1000);";

describe("when the helper stops by itself", () => {
  it("says at once why Kinemate could not start", async () => {
    const app = openApp(SILENT);
    (await app.helper()).kill("SIGKILL");
    await app.quits();
    expect(app.seen.box).toMatchObject({ title: "Kinemate could not start", words: `The helper stopped (SIGKILL).\n\nSee the log file:\n${app.logFile}` });
  });

  it("says so while the app is open, and quits", async () => {
    const app = openApp(answers());
    await app.shows();
    (await app.helper()).kill("SIGKILL");
    await app.quits();
    expect(app.seen.box).toMatchObject({ title: "Kinemate has to close", words: `The helper stopped (SIGKILL).\n\nSee the log file:\n${app.logFile}` });
  });

  it("writes its exit code as Windows does, so it can be looked up", async () => {
    const app = openApp(SILENT);
    // Windows ends a program so when it touches memory that isn't its own. No other system has a code this long, so the test says it.
    const code = 0xc0000005;
    Object.assign(await app.helper(), { exitCode: code }).emit("exit", code, null);
    await app.quits();
    expect(app.seen.box?.words).toContain("The helper stopped (exit code 3221225477).");
  });

  it("keeps in the log what it says after its other output has ended", async () => {
    const app = openApp(`
      const { closeSync, writeSync } = require("node:fs");
      closeSync(1);
      setTimeout(() => {
        writeSync(2, "the end");
        process.exit(1);
      }, 200);
    `);
    await app.quits();
    expect(app.seen.box?.words).toContain("The helper stopped (exit code 1).");
    expect(app.seen.box?.log).toBe("the end");
  });

  it("shows the message once its last words are in the log", async () => {
    const app = openApp(`
      console.log("ready");
      process.on("message", () => {
        console.error("the end");
        process.exit(1);
      });
    `);
    const helper = await app.helper();
    await vi.waitFor(() => expect(readFileSync(app.logFile, "utf8")).toBe("ready\n"), { timeout: 10_000 });
    // The app can hear that a program ended before it has read all of its words.
    helper.emit("exit", 1, null);
    helper.send("now");
    await app.quits();
    expect(app.seen.box?.log).toBe("ready\nthe end\n");
  });
});

describe("while Electron still gets ready", () => {
  it("starts the helper already, and keeps the message of one that stops until it can show", async () => {
    let ready = () => {};
    const app = openApp(SILENT, { ready: new Promise((resolve) => (ready = resolve)) });
    const helper = await app.helper();
    const ended = once(helper, "close");
    helper.kill("SIGKILL");
    await ended;
    // Longer than the message waits for the end of the log.
    await sleep(1_200);
    expect(app.seen.box).toBeUndefined();
    ready();
    await app.quits();
    expect(app.seen.box?.title).toBe("Kinemate could not start");
  });

  it("starts no helper once you quit", async () => {
    const app = openApp(SILENT, { ready: new Promise(() => {}) });
    app.electron.app.quit();
    await app.quits();
    await sleep(200);
    expect(app.hasHelper()).toBe(false);
  });

  it("starts no helper beside a Kinemate that is open", async () => {
    const app = openApp(SILENT, { first: false });
    await app.quits();
    await sleep(200);
    expect(app.hasHelper()).toBe(false);
  });
});

describe("the graphics chip", () => {
  it.each([
    { system: "win32", switches: ["force_high_performance_gpu"] },
    { system: "darwin", switches: [] },
  ])("is the fast one of two on Windows only ($system)", ({ system, switches }) => {
    Object.defineProperty(process, "platform", { value: system });
    // Electron never gets ready here: Chromium reads its switches before that. No helper starts beside an open Kinemate.
    const app = openApp(SILENT, { ready: new Promise(() => {}), first: false });
    expect(app.seen.switches).toEqual(switches);
  });
});

describe("the look for a new version", () => {
  it("waits until the app's window shows", async () => {
    const app = openApp(answers(300));
    const look = vi.spyOn(app.updater, "checkForUpdates").mockImplementation(async () => void expect(app.window().shown).toBe(true));
    await app.shows();
    expect(look).toHaveBeenCalledOnce();
  });

  it("doesn't wait for a start that takes long", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const app = openApp(SILENT);
    const look = vi.spyOn(app.updater, "checkForUpdates");
    await app.helper();
    await new Promise(setImmediate);
    expect(look).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(look).toHaveBeenCalledOnce();
  });
});

describe("when the app stops the helper", () => {
  it("quits with no message once you close the window", async () => {
    const app = openApp(answers());
    await app.shows();
    app.window().close();
    await app.quits();
    expect(app.seen).toMatchObject({ box: undefined, relaunches: 0 });
  });

  it("restarts for an update with no message", async () => {
    const app = openApp(answers());
    await app.shows();
    app.downloads("0.2.0");
    await app.ask(app.window(), "update:restart");
    await app.quits();
    expect(app.seen).toMatchObject({ box: undefined, relaunches: 0 });
  });
});

describe("when you open Kinemate again", () => {
  // Windows starts a second Kinemate, which gives way to this one. A Mac only tells this one.
  it.each(["second-instance", "activate"])("opens anew when the one before still quits (%s)", async (again) => {
    const app = openApp(answers(500));
    await app.shows();
    app.window().close();
    app.electron.app.emit(again);
    app.electron.app.emit(again);
    await app.quits();
    expect(app.seen.relaunches).toBe(1);
  });

  it("opens the new version when one waits", async () => {
    const app = openApp(answers(500));
    await app.shows();
    app.downloads("0.2.0");
    const install = vi.spyOn(app.updater, "quitAndInstall");
    app.window().close();
    app.electron.app.emit("second-instance");
    await app.quits();
    // Without a sound, and open it when done.
    expect(install.mock.calls).toEqual([[true, true]]);
    expect(app.seen.relaunches).toBe(0);
  });

  it("brings the open window to the front", async () => {
    const app = openApp(answers());
    await app.shows();
    const front = vi.spyOn(app.window(), "focus");
    app.electron.app.emit("second-instance");
    app.electron.app.emit("activate");
    expect(front).toHaveBeenCalledOnce();
    app.window().close();
    await app.quits();
    expect(app.seen.relaunches).toBe(0);
  });
});

describe("the version the helper hears", () => {
  it("is the app's own", async () => {
    const app = openApp(`console.log(process.env.KINEMATE_APP_VERSION); process.exit(1);`);
    await app.quits();
    expect(app.seen.box?.log.trim()).toBe("0.1.0");
  });
});

describe("a link that asks for a window of its own", () => {
  it("opens in Kinemate's one window when it is Kinemate's, else in the person's own browser", async () => {
    const app = openApp(answers());
    await app.shows();
    const window = app.window();
    const home = window.url;
    const module = `${home}/workspaces/1/modules/infeed`;
    expect(window.opens({ url: module })).toEqual({ action: "deny" });
    expect(window.url).toBe(module);
    // The second one is another site: what stands before the "@" is only a name.
    for (const away of ["https://github.com/yx-elite/kinemate", `${home}@example.com/`]) {
      expect(window.opens({ url: away })).toEqual({ action: "deny" });
      expect(app.seen.outside.at(-1)).toBe(away);
    }
    expect(window.url).toBe(module);
  });
});

describe("the window's own buttons", () => {
  it("are Windows' own on the page's row, in the colour of the page's words, whatever theme shows", async () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    const app = openApp(answers());
    await app.shows();
    const { nativeTheme } = app.electron;
    const buttons = () => app.window().options;
    expect(buttons()).toMatchObject({ titleBarStyle: "hidden", titleBarOverlay: { color: "#00000000", symbolColor: uiColors.light.ink, height: 40 } });

    app.tell("theme", "dark");
    expect(buttons().titleBarOverlay).toEqual({ color: "#00000000", symbolColor: uiColors.dark.ink, height: 40 });
    // The computer's own look counts only once the page follows it.
    nativeTheme.emit("updated");
    expect(buttons().titleBarOverlay).toMatchObject({ symbolColor: uiColors.dark.ink });
    app.tell("theme", "system");
    expect(buttons().titleBarOverlay).toMatchObject({ symbolColor: uiColors.light.ink });
    nativeTheme.dark = true;
    nativeTheme.emit("updated");
    expect(buttons().titleBarOverlay).toMatchObject({ symbolColor: uiColors.dark.ink });
    nativeTheme.inForcedColorsMode = true;
    nativeTheme.emit("updated");
    expect(buttons().titleBarOverlay).toMatchObject({ symbolColor: "the system's window-text" });

    // Nothing is left to colour once the window is gone.
    app.window().close();
    nativeTheme.emit("updated");
  });

  it("open in the theme you chose, on the page's own ground", async () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    const app = openApp(answers(), { settings: { theme: "dark" } });
    await app.shows();
    expect(app.window().options).toMatchObject({ backgroundColor: uiColors.dark.bg, titleBarOverlay: { symbolColor: uiColors.dark.ink } });
    expect(app.electron.nativeTheme.themeSource).toBe("dark");
  });

  it("are a Mac's three on a Mac, which keeps its own theme", async () => {
    Object.defineProperty(process, "platform", { value: "darwin" });
    const app = openApp(answers(), { settings: { theme: "dark" } });
    await app.shows();
    app.tell("theme", "dark");
    expect(app.window().options).toMatchObject({ titleBarStyle: "hidden", trafficLightPosition: { x: 14, y: 14 } });
    expect(app.window().options.titleBarOverlay).toBeUndefined();
    expect(app.electron.nativeTheme.themeSource).toBe("system");
  });
});
