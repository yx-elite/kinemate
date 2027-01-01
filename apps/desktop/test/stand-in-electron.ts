import * as programs from "node:child_process";
import { EventEmitter } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { onTestFinished, vi } from "vitest";
import * as words from "../../../packages/words/src/index.ts";

const desktop = path.join(import.meta.dirname, "..");
const load = createRequire(import.meta.url);

type MenuItem = { type?: string; label?: string; enabled?: boolean; click?: () => void };

/** A window that is never drawn. It keeps what the app does with it. */
class StandInWindow extends EventEmitter {
  /** The address it shows. */
  url = "";
  shown = false;
  gone = false;
  /** What the app opened it with, with the overlay as it is now. */
  options: { titleBarStyle?: string; titleBarOverlay?: object; backgroundColor?: string };
  /** What its page heard from the app, such as ["update:ready", "0.2.0"]. */
  heard: unknown[][] = [];
  /** What a menu did in its page, such as "paste". */
  edits: string[] = [];
  /** What its page does as it goes, such as a last save. */
  leaves: () => void = () => {};
  /** Its page asks to stay, as while it makes a video. */
  asksToStay = false;
  /** Its page doesn't answer any more, so only force closes it. */
  hangs = false;
  /** What the app hears of the requests of a page. */
  hears: Record<string, ((request: { id: number; method: string }, goOn: () => void) => void) | undefined> = {};
  /** What the app answers when a page asks for a window of its own, as a ⌘-click does. */
  opens: (asked: { url: string }) => { action: string } = () => ({ action: "allow" });
  webContents = Object.assign(new EventEmitter(), {
    setWindowOpenHandler: (answer: StandInWindow["opens"]) => void (this.opens = answer),
    send: (...message: unknown[]) => void this.heard.push(message),
    executeJavaScript: async () => {},
    session: { webRequest: Object.fromEntries(["onBeforeRequest", "onCompleted", "onErrorOccurred"].map((when) => [when, (hear: StandInWindow["hears"][string]) => void (this.hears[when] = hear)])) },
    // What a menu does with the words in a field.
    ...Object.fromEntries(["undo", "redo", "cut", "copy", "paste", "selectAll"].map((edit) => [edit, () => void this.edits.push(edit)])),
  });
  constructor(options: StandInWindow["options"]) {
    super();
    this.options = options;
  }
  setTitleBarOverlay(change: object) {
    this.options.titleBarOverlay = { ...this.options.titleBarOverlay, ...change };
  }
  isVisible = () => this.shown;
  isDestroyed = () => this.gone;
  isMinimized = () => false;
  isMaximized = () => false;
  isFullScreen = () => false;
  getBounds = () => ({ x: 0, y: 0, width: 10, height: 10 });
  getSize = () => [10, 10];
  setBounds() {}
  setOpacity() {}
  moveTop() {}
  focus() {}
  show() {
    this.shown = true;
  }
  close() {
    this.emit("close");
    if (this.hangs) return;
    const asks = { preventDefault: vi.fn() };
    if (this.asksToStay) this.webContents.emit("will-prevent-unload", asks);
    if (this.asksToStay && asks.preventDefault.mock.calls.length === 0) return;
    this.leaves();
    this.destroy();
  }
  destroy() {
    if (this.gone) return;
    this.gone = true;
    this.emit("closed");
  }
  /** Sends a save to the helper as the page goes. Electron starts it a moment after the window is gone. Gives the helper's answer. */
  async saves() {
    const request = { id: 1, method: "POST" };
    await new Promise((resolve) => setTimeout(resolve, 10));
    this.hears.onBeforeRequest?.(request, () => {});
    try {
      return await fetch(this.url, { method: "POST" }).then((answer) => answer.text());
    } catch {
      return "no helper";
    } finally {
      this.hears.onCompleted?.(request, () => {});
    }
  }
  async loadFile() {
    this.emit("ready-to-show");
  }
  async loadURL(url: string) {
    this.url = url;
    this.webContents.emit("did-navigate", {}, url);
    this.emit("ready-to-show");
  }
}

/** The look of all that the system draws: the computer's own, until the app sets another. */
class StandInTheme extends EventEmitter {
  /** The computer is dark. */
  dark = false;
  inForcedColorsMode = false;
  #source = "system";
  get themeSource() {
    return this.#source;
  }
  set themeSource(source: string) {
    this.#source = source;
    this.emit("updated");
  }
  get shouldUseDarkColors() {
    return this.#source === "system" ? this.dark : this.#source === "dark";
  }
}

/**
 * A stand-in for Electron, so the app's own code runs in plain Node: no window opens, and all it writes
 * goes into a temp folder that is gone after the test. `instead` gives a stand-in for other packages by
 * their name.
 */
export function standInElectron(instead: Record<string, unknown> = {}) {
  const temp = mkdtempSync(path.join(tmpdir(), "kinemate-desktop-"));
  onTestFinished(() => rmSync(temp, { recursive: true, force: true, maxRetries: 20 }));
  vi.stubEnv("KINEMATE_HOME", path.join(temp, "home"));
  const resources = path.join(temp, "resources");
  mkdirSync(resources);
  Object.defineProperty(process, "resourcesPath", { value: resources, configurable: true });

  const windows: StandInWindow[] = [];
  const left = () => windows.filter((window) => !window.gone);
  const answers = new Map<string, (event: object) => unknown>();
  const seen = {
    /** The box that says what is wrong, and what the helper's log held while it showed. */
    box: undefined as { title: string; words: string; log: string } | undefined,
    /** The app has quit. */
    over: false,
    /** How many more times Kinemate opens once it has quit. */
    relaunches: 0,
    /** The addresses opened in the person's own browser. */
    outside: [] as string[],
    /** The switches the app gave Chromium before Electron was ready to read them. */
    switches: [] as string[],
    /** The right-click menus that opened, and where. */
    menus: [] as { items: MenuItem[]; at: object }[],
  };
  const folder = (name: string) => {
    mkdirSync(path.join(temp, name), { recursive: true });
    return path.join(temp, name);
  };
  const app = Object.assign(new EventEmitter(), {
    isPackaged: true,
    commandLine: { appendSwitch: (name: string) => void seen.switches.push(name) },
    requestSingleInstanceLock: () => true,
    whenReady: async () => {},
    getPath: folder,
    getAppPath: () => temp,
    getName: () => "Kinemate",
    getVersion: () => "0.1.0",
    getPreferredSystemLanguages: () => ["en-US"],
    relaunch: () => void (seen.relaunches += 1),
    quit() {
      let waits = false;
      app.emit("before-quit", { preventDefault: () => void (waits = true) });
      if (waits) return;
      seen.over = true;
      for (const window of left()) window.close();
    },
  });
  const screen = { workArea: { x: 0, y: 0, width: 1440, height: 900 } };
  const electron = {
    app,
    BrowserWindow: class extends StandInWindow {
      static getAllWindows = left;
      static fromWebContents = (contents: unknown) => windows.find((window) => window.webContents === contents);
      constructor(options: StandInWindow["options"]) {
        super(options);
        windows.push(this);
        this.on("closed", () => !seen.over && left().length === 0 && app.emit("window-all-closed"));
      }
    },
    autoUpdater: new EventEmitter(),
    dialog: { showErrorBox: (title: string, text: string) => void (seen.box = { title, words: text, log: readFileSync(path.join(folder("logs"), "helper.log"), "utf8") }) },
    shell: { openExternal: (link: string) => void seen.outside.push(link) },
    ipcMain: Object.assign(new EventEmitter(), { handle: (channel: string, answer: (event: object) => unknown) => void answers.set(channel, answer) }),
    Menu: { setApplicationMenu() {}, buildFromTemplate: (items: MenuItem[]) => ({ popup: (at: object) => void seen.menus.push({ items, at }) }) },
    nativeTheme: new StandInTheme(),
    systemPreferences: { getColor: (name: string) => `the system's ${name}` },
    net: {} as object,
    session: { defaultSession: { setUserAgent() {}, getUserAgent: () => "" }, fromPartition: () => ({}) },
    screen: { getCursorScreenPoint: () => ({}), getDisplayNearestPoint: () => screen, getDisplayMatching: () => screen },
  };

  const packages: Record<string, unknown> = { electron, [path.join(resources, "bundle", "words.cjs")]: words, ...instead };
  const loader = Module as unknown as { _load: (name: string, ...rest: unknown[]) => unknown };
  const usual = loader._load;
  vi.spyOn(loader, "_load").mockImplementation((name, ...rest) => packages[name] ?? usual(name, ...rest));
  /** Runs a file of the app from its start, with nothing kept from another test. */
  const run = (file: string) => {
    for (const loaded of Object.keys(load.cache)) if (path.dirname(loaded) === desktop) delete load.cache[loaded];
    return load(path.join(desktop, file));
  };
  /** Asks the app over the bridge, as the page in this window does. */
  const ask = async (window: StandInWindow, channel: string) => answers.get(channel)!({ sender: window.webContents, senderFrame: { url: window.url } });
  return { ask, electron, logs: folder("logs"), resources, run, seen, windows };
}

/** A helper that answers, and takes `ms` to quit when the app asks it to. */
export const answers = (ms = 0) => `
  require("node:http").createServer((_, answer) => answer.end("ok")).listen(process.env.PORT, "127.0.0.1");
  process.on("message", () => setTimeout(() => process.exit(0), ${ms}));
`;

/**
 * Opens the whole app (`main.cjs`), with this code as its helper's server. `ready` settles when Electron is
 * ready, at once unless a test says otherwise, `first` says that no other Kinemate is open, and `settings` are the
 * choices saved on this computer. `python` is code that runs in place of the private Python, which is not there without it,
 * `runs` the program that runs it, and `loaded` the version whose geometry code this computer has loaded.
 */
export function openApp(server: string, { ready = Promise.resolve(), first = true, settings, python, runs = process.execPath, loaded }: { ready?: Promise<void>; first?: boolean; settings?: object; python?: string; runs?: string; loaded?: string } = {}) {
  const updater = Object.assign(new EventEmitter(), { checkForUpdates: async () => {}, quitAndInstall: (..._how: boolean[]) => electron.app.quit() });
  let helper: programs.ChildProcess | undefined;
  /** What the app started the private Python with, and whether its window showed by then. */
  const loads: { args: readonly string[]; child: programs.ChildProcess; shown: boolean }[] = [];
  const { ask, electron, logs, resources, run, seen, windows } = standInElectron({
    "electron-updater": { autoUpdater: updater },
    "node:child_process": {
      ...programs,
      spawn: (program: string, args: readonly string[], options: programs.SpawnOptions) => {
        const loading = program === privatePython;
        const child = programs.spawn(...(loading ? ([runs, ["-e", python!], options] as const) : ([program, args, options] as const)));
        if (loading) loads.push({ args, child, shown: windows[1].shown });
        else helper = child;
        // Its folder goes after the test, so it must have ended by then.
        const ended = new Promise((resolve) => child.once("close", resolve));
        onTestFinished(async () => {
          child.kill("SIGKILL");
          await ended;
        });
        return child;
      },
    },
    // Every port of Kinemate's own counts as taken, so a test never meets a Kinemate that runs here.
    "node:net": {
      ...net,
      createServer: () => {
        const probe = net.createServer();
        const listen = probe.listen.bind(probe) as (...how: unknown[]) => net.Server;
        return Object.assign(probe, { listen: (port: number, ...rest: unknown[]) => (port === 0 ? listen(port, ...rest) : (queueMicrotask(() => probe.emit("error", new Error("This port is taken."))), probe)) });
      },
    },
  });
  electron.app.whenReady = () => ready;
  electron.app.requestSingleInstanceLock = () => first;
  if (settings) {
    mkdirSync(process.env.KINEMATE_HOME!);
    writeFileSync(path.join(process.env.KINEMATE_HOME!, "settings.json"), JSON.stringify(settings));
  }
  const bundle = path.join(resources, "bundle");
  const privatePython = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
  const firstLoad = path.join(electron.app.getPath("userData"), "first-load.json");
  if (python !== undefined) {
    mkdirSync(path.dirname(privatePython), { recursive: true });
    writeFileSync(privatePython, "");
  }
  if (loaded) writeFileSync(firstLoad, JSON.stringify({ version: loaded }));
  mkdirSync(path.join(bundle, "web", "apps", "web"), { recursive: true });
  cpSync(path.join(desktop, "helper.cjs"), path.join(bundle, "helper.cjs"));
  writeFileSync(path.join(bundle, "web", "apps", "web", "server.js"), server);
  run("main.cjs");
  return {
    ask,
    /** Says something to the app over the bridge, with no answer. */
    tell: (channel: string, ...words: unknown[]) => electron.ipcMain.emit(channel, {}, ...words),
    electron,
    firstLoad,
    firstLoadLog: path.join(logs, "first-load.log"),
    loads,
    python: privatePython,
    run,
    logFile: path.join(logs, "helper.log"),
    seen,
    updater,
    /** This version is downloaded and waits. */
    downloads: (version: string) => {
      updater.emit("update-downloaded", { version });
      // On a Mac the system's own updater takes the file in after that.
      electron.autoUpdater.emit("update-downloaded");
    },
    /** The app's own window. The start screen is the one before it. */
    window: () => windows[1],
    /** Whether the app has started a helper. */
    hasHelper: () => helper !== undefined,
    /** The helper, once the app has started it. */
    helper: () => vi.waitFor(() => helper ?? Promise.reject(new Error("The app started no helper.")), { timeout: 10_000 }),
    /** Settles once the app's own window shows and the start screen is gone. */
    shows: () => vi.waitFor(() => (windows[0].gone && windows[1].shown) || Promise.reject(new Error("The window doesn't show.")), { timeout: 10_000 }),
    /** Settles once the app has quit. */
    quits: () => vi.waitFor(() => seen.over || Promise.reject(new Error("Kinemate is still open.")), { timeout: 10_000 }),
  };
}
