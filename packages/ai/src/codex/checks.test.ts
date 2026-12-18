import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Computer } from "../search.ts";
import { CODEX_PATH_VARIABLE, findCodex } from "./checks.ts";

let scratch: string | undefined;
afterAll(async () => scratch && (await rm(scratch, { recursive: true, force: true })));
async function put(file: string, text = ""): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}
async function home(name: string): Promise<string> {
  scratch ??= await mkdtemp(path.join(os.tmpdir(), "km-find-codex-"));
  return path.join(scratch, name);
}
const computer = (folder: string, more: Partial<Computer> = {}): Computer => ({ platform: "darwin", env: {}, home: folder, loginShellPath: async () => [], ...more });

describe("finding Codex", () => {
  it("looks in the folders installers use", async () => {
    const folder = await home("installed");
    await put(path.join(folder, ".local", "bin", "codex"));
    expect(await findCodex(computer(folder))).toBe(path.join(folder, ".local", "bin", "codex"));
  });

  it("takes its own variable first, for tests", async () => {
    const folder = await home("set");
    await put(path.join(folder, "my-codex"));
    expect(await findCodex(computer(folder, { env: { [CODEX_PATH_VARIABLE]: path.join(folder, "my-codex") } }))).toBe(path.join(folder, "my-codex"));
  });

  it("starts the script behind npm's launcher on Windows, never the launcher", async () => {
    const folder = await home("windows");
    const npm = path.join(folder, "npm");
    await put(path.join(npm, "codex.cmd"), '@ECHO off\r\nGOTO start\r\n:start\r\n"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
    await put(path.join(npm, "node_modules", "@openai", "codex", "bin", "codex.js"));
    const found = await findCodex(computer(folder, { platform: "win32", env: { PATH: npm, PATHEXT: ".EXE;.CMD", APPDATA: folder, LOCALAPPDATA: folder, PNPM_HOME: folder } }));
    expect(found).toBe(path.join(npm, "node_modules", "@openai", "codex", "bin", "codex.js"));
  });

  it("gives null when it isn't installed", async () => {
    const folder = await home("none");
    expect(await findCodex(computer(folder, { platform: "win32", env: { APPDATA: folder, LOCALAPPDATA: folder, PNPM_HOME: folder } }))).toBeNull();
  });
});
