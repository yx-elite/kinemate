import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { BusyError, NotAllowedError, TrashUnavailableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";
import { macFallbackCommand, moveToTrash, trashCommand, WINDOWS_TRASH_SCRIPT } from "./trash.ts";

useTempHome();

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

  it("uses Windows PowerShell -EncodedCommand and passes the folder only via environment variable", () => {
    const command = trashCommand("win32", strangeWin, { SystemRoot: "C:\\Windows" });
    expect(command.program).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(command.args.slice(0, 4)).toEqual(["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand"]);
    expect(command.env.KINEMATE_TRASH_PATH).toBe(strangeWin);
    const decoded = Buffer.from(command.args[4]!, "base64").toString("utf16le");
    expect(decoded).toBe(WINDOWS_TRASH_SCRIPT);
    expect(decoded).not.toContain(strangeWin);
    // Verify key Windows Recycle Bin guards and COM GUIDs are present in the script.
    expect(decoded).toContain('if (path.StartsWith(@"\\\\"))');
    expect(decoded).toContain('@"\\\\?\\UNC\\"');
    expect(decoded).toContain("BitBucket\\Volume\\");
    expect(decoded).toContain("NukeOnDelete");
    expect(decoded).toContain("MaxCapacity");
    expect(decoded).toContain("NoRecycleFiles");
    expect(decoded).toContain("3ad05575-8857-4850-9277-11b85bdb8e09");
    expect(decoded).toContain("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8");
    expect(decoded).toContain("04b0f1a7-9490-44bc-96e1-4296a31252e2");
    expect(decoded).toContain("(dwFlags & 0x0080u) == 0u");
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
    // Skip characters invalid in Windows filenames (`;` is valid everywhere, `'`, `$`, `[]`, `()`, Chinese are valid everywhere).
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

  it("maps busy and permission failures to BusyError and NotAllowedError without deleting", async () => {
    const folder = path.join(parent, "Line A.kinemate");
    await mkdir(folder);
    process.env.KINEMATE_TRASH_FAIL = "busy";
    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(BusyError);
    expect(await exists(folder)).toBe(true);

    process.env.KINEMATE_TRASH_FAIL = "not-allowed";
    await expect(moveToTrash(folder)).rejects.toBeInstanceOf(NotAllowedError);
    expect(await exists(folder)).toBe(true);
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
