import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { standInElectron } from "./test/stand-in-electron.ts";

const SYSTEM = process.platform;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Object.defineProperty(process, "platform", { value: SYSTEM });
});

const installerOf = (version: string) => `the installer of ${version}`;

/** A web server with releases, whose newest one a test sets. Only 0.1.1 downloads: any other breaks off. */
async function releases() {
  const feed = { newest: "0.1.1", url: "" };
  const server = http.createServer((request, response) => {
    const asked = request.url!.split("?")[0];
    const installer = installerOf(feed.newest);
    const file = { url: `Kinemate-${feed.newest}.exe`, sha512: createHash("sha512").update(installer).digest("base64"), size: installer.length };
    if (asked === "/latest.yml") response.end(JSON.stringify({ version: feed.newest, files: [file], path: file.url, sha512: file.sha512 }));
    else if (asked === "/Kinemate-0.1.1.exe") response.end(installer);
    else request.socket.destroy();
  });
  onTestFinished(() => void server.close());
  await once(server.listen(0, "127.0.0.1"), "listening");
  feed.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return feed;
}

/** The app with the updater for Windows itself, with Node's web requests in place of Electron's. `installs` is what it starts the installer with. */
async function windowsApp(feed: { url: string }) {
  Object.defineProperty(process, "platform", { value: "win32" });
  vi.useFakeTimers({ toFake: ["setInterval"] });
  const standIn = standInElectron();
  const { electron, resources, run } = standIn;
  electron.net = { request: ({ session: _, redirect: __, ...options }: Record<string, unknown>) => http.request(options) };
  vi.stubEnv("KINEMATE_UPDATE_FEED", feed.url);
  vi.stubEnv("LOCALAPPDATA", resources);
  writeFileSync(path.join(resources, "app-update.yml"), "updaterCacheDirName: kinemate-updater");
  // A new updater for each test: it remembers that it installed.
  const load = createRequire(import.meta.url);
  for (const file of Object.keys(load.cache)) if (/[\\/]electron-updater[\\/]/.test(file)) delete load.cache[file];
  const { autoUpdater } = load("electron-updater");
  const installs: { installer: string; isSilent: boolean; isForceRunAfter: boolean }[] = [];
  autoUpdater.doInstall = ({ isSilent, isForceRunAfter }: (typeof installs)[number]) => installs.push({ installer: readFileSync(autoUpdater.installerPath, "utf8"), isSilent, isForceRunAfter });
  const looks = vi.spyOn(autoUpdater, "checkForUpdates");
  /** Settles once the last look for a new version is over, with its download if there is one. */
  const looked = async () => (await looks.mock.results.at(-1)!.value)?.downloadPromise?.catch(() => {});
  const page = new electron.BrowserWindow();
  run("updates.cjs").startUpdates({ window: page, ours: () => true, beforeInstall: async () => {} }).look();
  await looked();
  return { ...standIn, page, looked, installs };
}

it("installs the version its notice names, also when the download of a newer one broke off since", async () => {
  const feed = await releases();
  const { ask, page, looked, installs, seen } = await windowsApp(feed);
  expect(page.heard).toEqual([["update:ready", "0.1.1"]]);

  feed.newest = "0.1.2";
  vi.advanceTimersByTime(4 * 60 * 60 * 1000);
  await looked();
  expect(await ask(page, "update:ready")).toBe("0.1.1");
  await ask(page, "update:restart");
  // The installer shows its window, and opens the new version when done.
  expect(installs).toEqual([{ installer: installerOf("0.1.1"), isSilent: false, isForceRunAfter: true }]);
  await vi.waitFor(() => expect(seen.over).toBe(true));
});

it("installs in silence at a quit, and doesn't open the app again", async () => {
  const { electron, installs } = await windowsApp(await releases());
  electron.app.emit("quit", {}, 0);
  expect(installs).toEqual([{ installer: installerOf("0.1.1"), isSilent: true, isForceRunAfter: false }]);
});
