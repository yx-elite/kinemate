import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type Computer, fileNames, findAcpProgram, olderThan, pathVariable, versionIn } from "./find-program.ts";
import { ANTIGRAVITY, GEMINI_CLI } from "./programs.ts";

// Each test gets its own pretend home, inside one scratch folder.
let scratch: string | undefined;
let homes = 0;
afterAll(async () => scratch && (await rm(scratch, { recursive: true, force: true })));
async function folder(): Promise<string> {
  scratch ??= await mkdtemp(path.join(os.tmpdir(), "km-find-acp-"));
  const home = path.join(scratch, `home-${++homes}`);
  await mkdir(home, { recursive: true });
  return home;
}
async function put(file: string, text = ""): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}
const computer = (home: string, more: Partial<Computer> = {}): Computer => ({ platform: "darwin", env: {}, home, loginShellPath: async () => [], ...more });

describe("finding an ACP program", () => {
  it("tries each ending in PATHEXT it can start on Windows, .com and .exe first", () => {
    expect(fileNames("agy", { platform: "win32", env: { PATHEXT: ".PS1;.CMD;.EXE;.VBS" } })).toEqual(["agy.com", "agy.exe", "agy.cmd"]);
    expect(fileNames("agy", { platform: "darwin", env: {} })).toEqual(["agy"]);
  });

  it("searches the search path, then your terminal's, then the installers' folders", async () => {
    // As this computer, so the search path is split as it really is (Windows paths hold a ":").
    const home = await folder();
    const here = (more: Partial<Computer> = {}) => computer(home, { platform: process.platform, ...more });
    const [name] = fileNames("agy", here());
    const installed = path.join(ANTIGRAVITY.installFolders(here())[0], name);
    await put(installed);
    expect(await findAcpProgram(ANTIGRAVITY, here())).toBe(installed);
    const shell = path.join(home, "shell");
    await put(path.join(shell, name));
    expect(await findAcpProgram(ANTIGRAVITY, here({ loginShellPath: async () => [shell] }))).toBe(path.join(shell, name));
    const onPath = path.join(home, "on-path");
    await put(path.join(onPath, name));
    expect(await findAcpProgram(ANTIGRAVITY, here({ env: { PATH: onPath }, loginShellPath: async () => [shell] }))).toBe(path.join(onPath, name));
  });

  it("takes its own variable first, for tests", async () => {
    const home = await folder();
    const set = path.join(home, "elsewhere", "agy");
    await put(set);
    expect(await findAcpProgram(ANTIGRAVITY, computer(home, { env: { [pathVariable(ANTIGRAVITY)]: set } }))).toBe(set);
    expect(pathVariable(GEMINI_CLI)).toBe("KINEMATE_GEMINI_CLI_PATH");
  });

  it("starts the script behind an npm launcher on Windows, never the launcher", async () => {
    const home = await folder();
    const npm = path.join(home, "npm");
    await put(path.join(npm, "gemini.cmd"), '@ECHO off\r\n"%dp0%\\node_modules\\@google\\gemini-cli\\dist\\index.js" %*\r\n');
    await put(path.join(npm, "node_modules", "@google", "gemini-cli", "dist", "index.js"));
    const found = await findAcpProgram(GEMINI_CLI, computer(home, { platform: "win32", env: { PATH: npm, PATHEXT: ".EXE;.CMD" } }));
    expect(found).toBe(path.join(npm, "node_modules", "@google", "gemini-cli", "dist", "index.js"));
  });

  it("gives null when it isn't installed", async () => {
    // As Windows, so every folder it searches is inside the pretend home.
    const home = await folder();
    expect(await findAcpProgram(ANTIGRAVITY, computer(home, { platform: "win32", env: { APPDATA: home, LOCALAPPDATA: home, PNPM_HOME: home } }))).toBeNull();
  });
});

describe("versions", () => {
  it("are read from what the program prints, and compared part by part", () => {
    expect(versionIn("Antigravity 1.5.25\n")).toBe("1.5.25");
    expect(versionIn("no version")).toBeUndefined();
    expect(olderThan("1.5.4", "1.5.5")).toBe(true);
    expect(olderThan("1.10.0", "1.9.9")).toBe(false);
    expect(olderThan("0.68.0", "0.68.0")).toBe(false);
  });
});
