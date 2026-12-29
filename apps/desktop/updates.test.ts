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

it("installs the version its notice names, also when the download of a newer one broke off since", async () => {
  // The updater for Windows itself runs here, with Node's web requests in place of Electron's.
  Object.defineProperty(process, "platform", { value: "win32" });
  vi.useFakeTimers({ toFake: ["setInterval"] });
  const feed = await releases();
  const { ask, electron, resources, run, seen } = standInElectron();
  electron.net = { request: ({ session: _, redirect: __, ...options }: Record<string, unknown>) => http.request(options) };
  vi.stubEnv("KINEMATE_UPDATE_FEED", feed.url);
  vi.stubEnv("LOCALAPPDATA", resources);
  writeFileSync(path.join(resources, "app-update.yml"), "updaterCacheDirName: kinemate-updater");
  const { autoUpdater } = createRequire(import.meta.url)("electron-updater");
  let installed;
  autoUpdater.doInstall = () => (installed = readFileSync(autoUpdater.installerPath, "utf8"));
  const looks = vi.spyOn(autoUpdater, "checkForUpdates");
  /** Settles once the last look for a new version is over, with its download if there is one. */
  const looked = async () => (await looks.mock.results.at(-1)!.value)?.downloadPromise?.catch(() => {});

  const page = new electron.BrowserWindow();
  run("updates.cjs").startUpdates({ window: page, ours: () => true, beforeInstall: async () => {} }).look();
  await looked();
  expect(page.heard).toEqual([["update:ready", "0.1.1"]]);

  feed.newest = "0.1.2";
  vi.advanceTimersByTime(4 * 60 * 60 * 1000);
  await looked();
  expect(await ask(page, "update:ready")).toBe("0.1.1");
  await ask(page, "update:restart");
  expect(installed).toBe(installerOf("0.1.1"));
  await vi.waitFor(() => expect(seen.over).toBe(true));
});
