import type { ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { constants, getPriority } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answers, openApp } from "./test/stand-in-electron.ts";

// A test starts real programs as the helper and as the private Python.
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const ENDLESS = "setInterval(() => {}, 1000)";
const loadedBy = (app: ReturnType<typeof openApp>) => existsSync(app.firstLoad) && JSON.parse(readFileSync(app.firstLoad, "utf8")).version;

/** An open app whose first load goes on until something stops it. */
async function whileItLoads() {
  const app = openApp(answers(), { python: ENDLESS });
  await app.shows();
  await vi.waitFor(() => expect(app.loads).toHaveLength(1));
  return { app, child: app.loads[0].child };
}

/** Restarts for an update, which quits Kinemate once it installs. */
async function restarts(app: ReturnType<typeof openApp>) {
  app.downloads("0.2.0");
  await app.ask(app.window(), "update:restart");
  await app.quits();
}

describe("the first load of the geometry code", () => {
  it("starts once the window shows, at low priority, and is noted for this version", async () => {
    const app = openApp(answers(), { python: "setTimeout(() => {}, 300)" });
    await vi.waitFor(() => expect(app.loads).toHaveLength(1), { timeout: 10_000 });
    expect(app.loads[0].shown).toBe(true);
    expect(app.loads[0].args.join(" ")).toContain("kinemate_worker.process");
    await vi.waitFor(() => expect(getPriority(app.loads[0].child.pid)).toBe(constants.priority.PRIORITY_LOW));
    await vi.waitFor(() => expect(loadedBy(app)).toBe("0.1.0"), { timeout: 10_000 });
  });

  it.each([
    { loaded: "0.1.0", loads: 0 },
    { loaded: "0.0.9", loads: 1 },
  ])("comes once for each version (this is 0.1.0, $loaded was loaded)", async ({ loaded, loads }) => {
    const app = openApp(answers(), { python: "", loaded });
    await app.shows();
    await sleep(200);
    expect(app.loads).toHaveLength(loads);
  });

  it("only writes to its log when it fails, and doesn't come again", async () => {
    const app = openApp(answers(), { python: `console.error("No module named OCP"); process.exit(1)` });
    await app.shows();
    await vi.waitFor(() => expect(loadedBy(app)).toBe("0.1.0"), { timeout: 10_000 });
    expect(readFileSync(app.firstLoadLog, "utf8")).toBe("No module named OCP\nEnded with code 1.\n");
    expect(app.seen).toMatchObject({ box: undefined, over: false });
  });

  it("doesn't come again after a crash, and its log says so", async () => {
    const { app, child } = await whileItLoads();
    // As the system ends it, not the app.
    process.kill(child.pid!, "SIGKILL");
    await vi.waitFor(() => expect(loadedBy(app)).toBe("0.1.0"), { timeout: 10_000 });
    expect(readFileSync(app.firstLoadLog, "utf8")).toMatch(/^Ended (by SIGKILL|with code \d+)\.\n$/);
  });

  it("loads without a log when that can't be opened", async () => {
    const app = openApp(answers(), { python: "" });
    // A folder in its place.
    mkdirSync(app.firstLoadLog, { recursive: true });
    await vi.waitFor(() => expect(loadedBy(app)).toBe("0.1.0"), { timeout: 10_000 });
    expect(app.seen).toMatchObject({ box: undefined, over: false });
  });

  it("never stands in the way of the start when it can't even start", async () => {
    // Node refuses a zero in a program's words at once, as Windows does with a program it can't read.
    const app = openApp(answers(), { python: "\0" });
    await app.shows();
    await vi.waitFor(() => expect(readFileSync(app.firstLoadLog, "utf8")).toContain("null bytes"));
    await sleep(100);
    expect(app.seen).toMatchObject({ box: undefined, over: false });
  });

  it("is over when the system refuses it a moment later, and an update still installs", async () => {
    const app = openApp(answers(), { python: "", runs: "/no/such/python" });
    await app.shows();
    await vi.waitFor(() => expect(loadedBy(app)).toBe("0.1.0"));
    expect(readFileSync(app.firstLoadLog, "utf8")).toContain("ENOENT");
    await restarts(app);
  });

  it.each([
    { how: "throws", kill: () => expect.fail("It can't be stopped.") },
    { how: "says an error", kill: (child: ChildProcess) => child.emit("error", new Error("It can't be stopped.")) },
  ])("never stands in the way of an update when stopping it $how", async ({ kill }) => {
    const { app, child } = await whileItLoads();
    const end = child.kill.bind(child);
    child.kill = () => {
      child.kill = end;
      return kill(child);
    };
    await restarts(app);
  });

  it("stops at once when you quit, and comes again at the next start", async () => {
    const { app, child } = await whileItLoads();
    app.electron.app.quit();
    await app.quits();
    await vi.waitFor(() => expect(child.exitCode ?? child.signalCode).not.toBeNull());
    await sleep(100);
    expect(loadedBy(app)).toBe(false);
  });

  it.each([
    { ends: "a moment later", after: 500, gone: true },
    { ends: "not at all", after: 60_000, gone: false },
  ])("is waited for when you quit, but a second at most (it ends $ends)", async ({ after, gone }) => {
    const { app, child } = await whileItLoads();
    const end = child.kill.bind(child);
    child.kill = () => {
      const later = setTimeout(end, after, "SIGKILL");
      child.kill = (how) => (clearTimeout(later), end(how));
      return true;
    };
    const from = Date.now();
    app.electron.app.quit();
    await app.quits();
    expect(child.signalCode !== null || child.exitCode !== null).toBe(gone);
    expect(Date.now() - from).toBeLessThan(4_000);
  });

  it("doesn't start any more when you quit just as the window shows", async () => {
    const app = openApp(answers(), { python: ENDLESS });
    await app.helper();
    const window = app.window();
    window.hangs = true;
    window.show = () => {
      window.shown = true;
      app.electron.app.quit();
    };
    await app.quits();
    expect(app.loads).toHaveLength(0);
  });

  it("never comes in an app that runs from the code", async () => {
    const app = openApp(answers(), { python: "", loaded: "0.1.0" });
    await app.shows();
    app.electron.app.isPackaged = false;
    app.run("first-load.cjs").loadOnce(app.python);
    app.electron.app.isPackaged = true;
    app.electron.app.getVersion = () => "0.2.0";
    expect(app.loads).toHaveLength(0);
    app.run("first-load.cjs").loadOnce(app.python);
    expect(app.loads).toHaveLength(1);
  });
});
