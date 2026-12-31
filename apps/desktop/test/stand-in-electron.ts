import * as programs from "node:child_process";
import { EventEmitter, once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { onTestFinished, vi } from "vitest";
import * as words from "../../../packages/words/src/index.ts";

const desktop = path.join(import.meta.dirname, "..");
const load = createRequire(import.meta.url);

/** A window that is never drawn. It keeps what the app does with it. */
class StandInWindow extends EventEmitter {
  /** The address it shows. */
  url = "";
  shown = false;
  gone = false;
  /** What its page heard from the app, such as ["update:ready", "0.2.0"]. */
  heard: unknown[][] = [];
  /** What the app answers when a page asks for a window of its own, as a ⌘-click does. */
  opens: (asked: { url: string }) => { action: string } = () => ({ action: "allow" });
  webContents = Object.assign(new EventEmitter(), {
    setWindowOpenHandler: (answer: StandInWindow["opens"]) => void (this.opens = answer),
    send: (...message: unknown[]) => void this.heard.push(message),
    executeJavaScript: async () => {},
  });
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
    this.gone = true;
    this.emit("closed");
  }
  destroy() {
    this.close();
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
      constructor() {
        super();
        windows.push(this);
        this.on("closed", () => !seen.over && left().length === 0 && app.emit("window-all-closed"));
      }
    },
    autoUpdater: new EventEmitter(),
    dialog: { showErrorBox: (title: string, text: string) => void (seen.box = { title, words: text, log: readFileSync(path.join(folder("logs"), "helper.log"), "utf8") }) },
    shell: { openExternal: (link: string) => void seen.outside.push(link) },
    ipcMain: Object.assign(new EventEmitter(), { handle: (channel: string, answer: (event: object) => unknown) => void answers.set(channel, answer) }),
    Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
    nativeTheme: { shouldUseDarkColors: false },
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

/**
 * Opens the whole app (`main.cjs`), with this code as its helper's server. `ready` settles when Electron is
 * ready, at once unless a test says otherwise, and `first` says that no other Kinemate is open.
 */
export function openApp(server: string, { ready = Promise.resolve(), first = true }: { ready?: Promise<void>; first?: boolean } = {}) {
  const updater = Object.assign(new EventEmitter(), { checkForUpdates: async () => {}, quitAndInstall: (..._how: boolean[]) => electron.app.quit() });
  let helper: programs.ChildProcess | undefined;
  const { ask, electron, logs, resources, run, seen, windows } = standInElectron({
    "electron-updater": { autoUpdater: updater },
    "node:child_process": {
      ...programs,
      spawn: (...call: Parameters<typeof programs.spawn>) => {
        const child = programs.spawn(...call);
        helper = child;
        // Its folder goes after the test, so it must have ended by then.
        const ended = once(child, "close");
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
  const bundle = path.join(resources, "bundle");
  mkdirSync(path.join(bundle, "web", "apps", "web"), { recursive: true });
  cpSync(path.join(desktop, "helper.cjs"), path.join(bundle, "helper.cjs"));
  writeFileSync(path.join(bundle, "web", "apps", "web", "server.js"), server);
  run("main.cjs");
  return {
    ask,
    electron,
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
