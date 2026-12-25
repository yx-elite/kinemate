import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Computer, loginShellPath } from "../search.ts";
import { findClaudeCode } from "./find-claude-code.ts";
import { npmLauncher, pnpmLauncher, put, scratchFolder } from "./test-helpers.ts";

/** A pretend Windows computer whose user folder is `home`, with nothing on its search path. */
function windowsAt(home: string): Computer {
  const env = {
    PATH: "",
    USERPROFILE: home,
    APPDATA: path.join(home, "AppData", "Roaming"),
    LOCALAPPDATA: path.join(home, "AppData", "Local"),
  };
  return { platform: "win32", env, home, loginShellPath: async () => [] };
}

describe("findClaudeCode on Windows", () => {
  it("finds npm's Claude Code next to its launcher", async () => {
    const home = await scratchFolder();
    const npm = path.join(home, "AppData", "Roaming", "npm");
    await put(path.join(npm, "claude.cmd"), npmLauncher("node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"));
    const program = await put(path.join(npm, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"));
    expect(await findClaudeCode(windowsAt(home))).toBe(program);
  });

  it("finds pnpm's Claude Code by reading its launcher", async () => {
    const home = await scratchFolder();
    const pnpm = path.join(home, "AppData", "Local", "pnpm");
    await put(path.join(pnpm, "claude.cmd"), pnpmLauncher("global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js"));
    const program = await put(path.join(pnpm, "global", "5", "node_modules", "@anthropic-ai", "claude-code", "cli.js"));
    expect(await findClaudeCode(windowsAt(home))).toBe(program);
  });

  it("finds the native installer's claude.exe", async () => {
    const home = await scratchFolder();
    const program = await put(path.join(home, ".local", "bin", "claude.exe"));
    expect(await findClaudeCode(windowsAt(home))).toBe(program);
  });

  it("finds WinGet's link, and its package folder when there is no link", async () => {
    const home = await scratchFolder();
    const winget = path.join(home, "AppData", "Local", "Microsoft", "WinGet");
    const installed = await put(
      path.join(winget, "Packages", "Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe", "claude.exe"),
    );
    expect(await findClaudeCode(windowsAt(home))).toBe(installed);
    const link = await put(path.join(winget, "Links", "claude.exe"));
    expect(await findClaudeCode(windowsAt(home))).toBe(link);
  });

  it("gives missing for a launcher that points nowhere", async () => {
    const home = await scratchFolder();
    await put(path.join(home, "AppData", "Roaming", "npm", "claude.cmd"), npmLauncher("node_modules\\gone\\cli.js"));
    expect(await findClaudeCode(windowsAt(home))).toBeNull();
  });
});

describe("findClaudeCode on Mac and Linux", () => {
  // A pretend Mac can't use a Windows disk: `C:\...` has the `:` that Mac search paths split on.
  it.skipIf(process.platform === "win32")("looks on the search path first, then your terminal's, then the installers' folders", async () => {
    const home = await scratchFolder();
    const installer = await put(path.join(home, ".local", "bin", "claude"));
    const computer: Computer = { platform: "darwin", env: { PATH: "" }, home, loginShellPath: async () => [] };
    expect(await findClaudeCode(computer)).toBe(installer);

    const terminal = await put(path.join(home, "terminal-bin", "claude"));
    computer.loginShellPath = async () => [path.dirname(terminal)];
    expect(await findClaudeCode(computer)).toBe(terminal);

    const searchPath = await put(path.join(home, "search-bin", "claude"));
    computer.env = { PATH: path.dirname(searchPath) };
    expect(await findClaudeCode(computer)).toBe(searchPath);
  });

  it.skipIf(process.platform === "win32" || !process.env.SHELL)("asks your login shell for its search path", async () => {
    expect(await loginShellPath(process.env)).toContain("/usr/bin");
  });
});
