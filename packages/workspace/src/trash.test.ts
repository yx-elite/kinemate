import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BusyError, TrashUnavailableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { tempFolder, tree, useTempHome } from "./test-helpers.ts";
import { macFallbackCommand, moveToTrash, trashCommand } from "./trash.ts";

useTempHome();

/** Windows CreateProcess command-line and single environment variable limit. */
const WINDOWS_LIMIT = 32_767;

describe("trashCommand", () => {
  const strangePosix = "/work/Line 'A' $1; [test] (v2) 产线.kinemate";
  const strangeWin = "C:\\Work\\Line 'A' $1; [test] (v2) 产线.kinemate";

  it("uses /usr/bin/trash with -s on macOS", () => {
    const command = trashCommand("darwin", strangePosix, {});
    expect(command.program).toBe("/usr/bin/trash");
    expect(command.args).toEqual(["-s", strangePosix]);
  });

  it("passes the folder as a separate argument to osascript in the older-macOS fallback", () => {
    const command = macFallbackCommand(strangePosix, {});
    expect(command.program).toBe("/usr/bin/osascript");
    expect(command.args.slice(0, 3)).toEqual(["-l", "JavaScript", "-e"]);
    expect(command.args[3]).not.toContain(strangePosix);
    expect(command.args[4]).toBe(strangePosix);
  });

  it("keeps the Windows command line and every environment variable well under 32,767 characters", () => {
    const command = trashCommand("win32", strangeWin, { SystemRoot: "C:\\Windows" });
    expect(command.program).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(command.args.slice(0, 4)).toEqual(["-NoProfile", "-NonInteractive", "-STA", "-Command"]);
    expect(command.args[4]).not.toContain(strangeWin);
    expect(command.env.KINEMATE_TRASH_PATH).toBe(strangeWin);
    expect(command.env.KINEMATE_TRASH_CS).not.toContain(strangeWin);

    const commandLine = [command.program, ...command.args].join(" ");
    expect(commandLine.length).toBeLessThan(1_000);
    expect(commandLine.length).toBeLessThan(WINDOWS_LIMIT);
    for (const value of [command.env.KINEMATE_TRASH_CS, command.env.KINEMATE_TRASH_PATH]) {
      expect(value!.length).toBeLessThan(10_000);
      expect(value!.length).toBeLessThan(WINDOWS_LIMIT);
    }
  });

  it("falls back to powershell.exe when SystemRoot is unset on Windows", () => {
    const command = trashCommand("win32", strangeWin, {});
    expect(command.program).toBe("powershell.exe");
  });

  it("uses gio trash on Linux", () => {
    const command = trashCommand("linux", strangePosix, {});
    expect(command.program).toBe("gio");
    expect(command.args).toEqual(["trash", "--", strangePosix]);
  });

  it("uses KINEMATE_TRASH when set", () => {
    const command = trashCommand("darwin", strangePosix, { KINEMATE_TRASH: "/fake/trash.mjs" });
    expect(command.program).toBe("/fake/trash.mjs");
    expect(command.args).toEqual([strangePosix]);
  });
});

describe("moveToTrash", () => {
  let parent: string;
  beforeEach(async () => {
    parent = await tempFolder("trash");
  });

  it("moves a folder with strange characters to the stand-in trash under its exact name", async () => {
    const name = "Line 'A' $1; [test] (v2) 产线.kinemate";
    const folder = path.join(parent, name);
    await mkdir(folder);
    await writeFile(path.join(folder, "workspace.json"), "{}");

    await moveToTrash(folder);

    expect(await exists(folder)).toBe(false);
    expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual([name]);
    expect(await exists(path.join(process.env.KINEMATE_TRASH_DIR!, name, "workspace.json"))).toBe(true);
  });

  it("throws TrashUnavailableError and leaves the folder intact when trash is unavailable", async () => {
    const folder = path.join(parent, "Line A.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH_FAIL = "unavailable";

    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    expect(await exists(folder)).toBe(true);
  });

  it("goes by exit code only, ignoring words like 'in use' or 'permission denied' in stderr", async () => {
    const folder = path.join(parent, "Press in use.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH_FAIL = "stderr-trap";

    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    expect(await exists(folder)).toBe(true);

    process.env.KINEMATE_TRASH_FAIL = "busy";
    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(BusyError);
    expect(await exists(folder)).toBe(true);
  });

  it("succeeds when the folder is gone even if the trash program exited non-zero", async () => {
    const folder = path.join(parent, "Line A.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH_FAIL = "gone-bad-exit";

    await expect(moveToTrash(folder)).resolves.toBeUndefined();
    expect(await exists(folder)).toBe(false);
    expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual(["Line A.kinemate"]);
  });

  it("fails for a linked folder whose drive dropped off meanwhile", async () => {
    const link = path.join(parent, "Line A.kinemate");
    await symlink(path.join(parent, "dropped-off"), link, "junction");
    process.env.KINEMATE_TRASH_FAIL = "unavailable";

    await expect(moveToTrash(link)).rejects.toBeInstanceOf(TrashUnavailableError);
  });

  it("throws TrashUnavailableError if the trash program exits 0 without removing the folder", async () => {
    const folder = path.join(parent, "Line A.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH_FAIL = "still-there";

    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    expect(await exists(folder)).toBe(true);
  });

  it("throws TrashUnavailableError when the trash program cannot be started", async () => {
    const folder = path.join(parent, "Line A.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH = path.join(parent, "no-such-trash-program");

    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    expect(await exists(folder)).toBe(true);
  });
});

/** Runs the real Windows PowerShell/IFileOperation script against the real Recycle Bin on Windows CI only. */
describe.runIf(process.platform === "win32" && Boolean(process.env.CI))("moveToTrash on real Windows CI", () => {
  const ps = (script: string, extraEnv: Record<string, string> = {}) =>
    runProgram("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], {
      env: { ...process.env, ...extraEnv },
      timeoutMs: 30_000,
    });

  let parent: string;
  let volumeKey: string;
  let originalRegJson: string;

  async function seedFolder(root: string, name: string, files: Record<string, string | Buffer>) {
    const folder = path.join(root, name);
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(folder, rel);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, content);
    }
    return folder;
  }

  async function withBitBucket(values: Record<string, number>, work: () => Promise<void>) {
    const setLines = Object.entries(values)
      .map(([k, v]) => `Set-ItemProperty -Path $env:KM_REG -Name '${k}' -Value ${v} -Type DWord`)
      .join("; ");
    const set = await ps(`if (-not (Test-Path $env:KM_REG)) { New-Item -Path $env:KM_REG -Force | Out-Null }; ${setLines}`, { KM_REG: volumeKey });
    expect(set.code, set.stderr).toBe(0);
    try {
      await work();
    } finally {
      const restoreScript = [
        "$orig = $env:KM_ORIG | ConvertFrom-Json",
        "if (-not $orig.existed) {",
        "  if (Test-Path $env:KM_REG) { Remove-Item -Path $env:KM_REG -Force }",
        "} else {",
        "  foreach ($name in @('NukeOnDelete','MaxCapacity')) {",
        "    if ($null -eq $orig.$name) { Remove-ItemProperty -Path $env:KM_REG -Name $name -ErrorAction SilentlyContinue }",
        "    else { Set-ItemProperty -Path $env:KM_REG -Name $name -Value ([int]$orig.$name) -Type DWord }",
        "  }",
        "}",
      ].join("\n");
      const restored = await ps(restoreScript, { KM_REG: volumeKey, KM_ORIG: originalRegJson });
      expect(restored.code, restored.stderr).toBe(0);
    }
  }

  beforeAll(async () => {
    // Expand 8.3 short paths (such as RUNNER~1 on Windows CI) so Original Location matches Shell.Application.
    parent = realpathSync.native(await tempFolder("win-trash"));
    const drive = path.win32.parse(parent).root.slice(0, 1);
    // Not Get-Volume: its module alone can take PowerShell more than ten seconds to load here.
    const vol = await runProgram("mountvol.exe", [`${drive}:\\`, "/L"], { env: process.env, timeoutMs: 30_000 });
    expect(vol.code, vol.stderr).toBe(0);
    const match = vol.stdout.match(/\{[0-9a-fA-F-]{36}\}/);
    expect(match, vol.stdout).not.toBeNull();
    volumeKey = `HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\${match![0]}`;
    const snap = await ps(
      "$k = Get-ItemProperty -Path $env:KM_REG -ErrorAction SilentlyContinue; @{ existed = ($null -ne $k); NukeOnDelete = if ($k) { $k.NukeOnDelete } else { $null }; MaxCapacity = if ($k) { $k.MaxCapacity } else { $null } } | ConvertTo-Json -Compress",
      { KM_REG: volumeKey },
    );
    expect(snap.code, snap.stderr).toBe(0);
    originalRegJson = snap.stdout.trim();
  }, 60_000);

  beforeEach(() => {
    delete process.env.KINEMATE_TRASH;
    delete process.env.KINEMATE_TRASH_DIR;
  });

  afterAll(async () => {
    await rm(parent, { recursive: true, force: true });
  });

  it("moves a strangely named folder to the Recycle Bin under its original name and location", async () => {
    const name = "Line 'A' $1; [test] (v2) 产线.kinemate";
    const folder = await seedFolder(parent, name, { "workspace.json": "{}", "modules/infeed/module.json": "{}" });

    await moveToTrash(folder);

    expect(await exists(folder)).toBe(false);
    const check = await ps(
      "$s = New-Object -ComObject Shell.Application; $b = $s.NameSpace(10); $hit = $b.Items() | Where-Object { $_.Name -eq $env:KM_NAME -and $b.GetDetailsOf($_, 1) -ieq $env:KM_DIR }; if ($hit) { 'FOUND' } else { 'MISSING' }",
      { KM_NAME: name, KM_DIR: parent },
    );
    expect(check.code, check.stderr).toBe(0);
    expect(check.stdout.trim()).toBe("FOUND");
  }, 60_000);

  it("refuses and leaves the folder whole when NukeOnDelete is enabled on the volume", async () => {
    const folder = await seedFolder(parent, "NukeTest.kinemate", { "workspace.json": "{}", "modules/infeed/module.json": "{}", "exports/a.txt": "keep" });
    const before = await tree(folder);

    await withBitBucket({ NukeOnDelete: 1 }, async () => {
      await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    });

    expect(await tree(folder)).toEqual(before);
  }, 60_000);

  it("refuses and leaves the folder whole when it exceeds the volume's MaxCapacity", async () => {
    const folder = await seedFolder(parent, "TooBig.kinemate", {
      "workspace.json": "{}",
      "modules/infeed/module.json": "{}",
      "exports/big.bin": Buffer.alloc(2 * 1024 * 1024, 65),
    });
    const before = await tree(folder);

    await withBitBucket({ NukeOnDelete: 0, MaxCapacity: 1 }, async () => {
      await expect(moveToTrash(folder)).rejects.toBeInstanceOf(TrashUnavailableError);
    });

    expect(await tree(folder)).toEqual(before);
  }, 60_000);

  it("refuses and leaves every file whole when a file inside is held open by another program", async () => {
    const folder = await seedFolder(parent, "Locked.kinemate", {
      "workspace.json": "{}",
      "a.txt": "1",
      "b.txt": "2",
      "c.txt": "3",
      "held.bin": "locked",
    });
    const before = await tree(folder);
    const locker = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "$f = [IO.File]::Open($env:KM_LOCK, 'Open', 'ReadWrite', 'None'); [Console]::Out.WriteLine('READY'); [Console]::Out.Flush(); Start-Sleep 60; $f.Close()"],
      { env: { ...process.env, KM_LOCK: path.join(folder, "held.bin") }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    await new Promise<void>((resolve, reject) => {
      locker.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        if (chunk.includes("READY")) resolve();
      });
      locker.on("error", reject);
      locker.on("exit", () => reject(new Error("locker exited early")));
    });
    try {
      await expect(moveToTrash(folder)).rejects.toBeInstanceOf(BusyError);
    } finally {
      locker.kill();
      await new Promise((resolve) => locker.once("exit", resolve));
    }

    expect(await tree(folder)).toEqual(before);
  }, 60_000);

  it("refuses a UNC network share path and leaves the folder whole", async () => {
    const shareRoot = await tempFolder("win-share");
    const shareName = `kmtrash${Date.now().toString(36)}`;
    const localFolder = await seedFolder(shareRoot, "Shared.kinemate", { "workspace.json": "{}", "modules/infeed/module.json": "{}", "exports/a.txt": "keep" });
    const before = await tree(localFolder);
    const created = await ps("New-SmbShare -Name $env:KM_SHARE -Path $env:KM_PATH -FullAccess Everyone | Out-Null", { KM_SHARE: shareName, KM_PATH: shareRoot });
    expect(created.code, created.stderr).toBe(0);
    try {
      await expect(moveToTrash(`\\\\localhost\\${shareName}\\Shared.kinemate`)).rejects.toBeInstanceOf(TrashUnavailableError);
    } finally {
      await ps("Remove-SmbShare -Name $env:KM_SHARE -Force", { KM_SHARE: shareName });
    }

    expect(await tree(localFolder)).toEqual(before);
  }, 60_000);
});
