import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isNetworkPath, isOnNetwork } from "./location.ts";

describe("isOnNetwork", () => {
  const mapped = new Set(["Z"]);

  it("counts a Windows share, a mapped drive in any case and a Mac volume as a network drive", () => {
    expect(isOnNetwork("\\\\server\\share\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("Z:\\Lines\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("z:\\Lines\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("/Volumes/Share/Line.kinemate", mapped)).toBe(true);
  });

  it("counts a drive that isn't mapped and the home folder as this computer", () => {
    expect(isOnNetwork("C:\\Users\\Ali\\Line.kinemate", mapped)).toBe(false);
    expect(isOnNetwork(path.join(os.homedir(), "Documents"), mapped)).toBe(false);
  });
});

describe("isNetworkPath", () => {
  it("counts ~/Documents as this computer", async () => {
    expect(await isNetworkPath(path.join(os.homedir(), "Documents"))).toBe(false);
  });
});

describe("isNetworkPath on Windows", () => {
  const platform = process.platform;
  afterEach(() => {
    Object.defineProperty(process, "platform", { value: platform });
    vi.doUnmock("node:child_process");
  });

  it("answers without waiting seconds for PowerShell, asks it once, and uses its answer once it comes", async () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    let answer: ((error: Error | null, stdout: string) => void) | undefined;
    const execFile = vi.fn((_file: string, _args: string[], _options: object, callback: typeof answer) => void (answer = callback));
    vi.doMock("node:child_process", () => ({ execFile }));
    vi.resetModules();
    const { isNetworkPath } = await import("./location.ts");

    // PowerShell hasn't answered yet, so Z: isn't known to be a network drive.
    expect(await isNetworkPath("Z:\\Lines\\Line.kinemate")).toBe(false);
    answer?.(null, "Z:\r\n");
    expect(await isNetworkPath("Z:\\Lines\\Line.kinemate")).toBe(true);
    expect(await isNetworkPath("C:\\Users\\Ali\\Line.kinemate")).toBe(false);
    expect(execFile).toHaveBeenCalledOnce();
  });
});
