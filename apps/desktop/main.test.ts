import { afterEach, describe, expect, it, vi } from "vitest";
import { openApp } from "./test/stand-in-electron.ts";

// A test starts a real program as the helper, which takes a moment on a slow computer.
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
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
    expect(app.seen.box).toMatchObject({ title: "Kinemate could not start", words: `The helper stopped (SIGKILL).\n\nWhat it said is in:\n${app.logFile}` });
  });

  it("says so while the app is open, and quits", async () => {
    const app = openApp(answers());
    await app.shows();
    (await app.helper()).kill("SIGKILL");
    await app.quits();
    expect(app.seen.box).toMatchObject({ title: "Kinemate has to close", words: `The helper stopped (SIGKILL).\n\nWhat it said is in:\n${app.logFile}` });
  });

  it("writes its exit code as Windows does, so it can be looked up", async () => {
    const app = openApp(SILENT);
    // Windows ends a program so when it touches memory that isn't its own. No other system has a code this long, so the test says it.
    const code = 0xc0000005;
    Object.assign(await app.helper(), { exitCode: code }).emit("exit", code, null);
    await app.quits();
    expect(app.seen.box?.words).toContain("The helper stopped (exit code 3221225477).");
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
    app.updater.emit("update-downloaded", { version: "0.2.0" });
    // On a Mac the system's own updater takes the file in after that.
    app.electron.autoUpdater.emit("update-downloaded");
    await app.ask(app.window(), "update:restart");
    await app.quits();
    expect(app.seen).toMatchObject({ box: undefined, relaunches: 0 });
  });
});
