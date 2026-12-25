import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Turns a path a person typed or pasted into a full path. It trims the text, expands a leading ~,
 * drops a trailing slash, and reads a relative path from the home folder.
 */
export function resolveTypedPath(typed: string): string {
  const text = typed.trim();
  const home = os.homedir();
  const expanded = text === "~" || /^~[/\\]/.test(text) ? path.join(home, text.slice(1)) : text;
  return path.resolve(home, expanded);
}

/** A path written for people: on macOS and Linux the home folder becomes ~. */
export function displayPath(target: string): string {
  const home = os.homedir();
  if (process.platform === "win32") return target;
  if (target === home) return "~";
  return target.startsWith(home + path.sep) ? `~${target.slice(home.length)}` : target;
}

/** The drive a path is on: `z:\`, `\\server\share\`, a Mac's `/Volumes/Share`, or `/` for a Mac's or Linux's own disk. */
export const driveOf = (target: string) => /^\/Volumes\/[^/]+/.exec(target)?.[0] ?? path.parse(target).root.toLowerCase();

/**
 * True for a folder on a network drive: a Windows share (\\server\share), a Windows drive letter
 * in `networkDrives` (such as "Z"), or a Mac volume under /Volumes/.
 */
export function isOnNetwork(target: string, networkDrives: ReadonlySet<string>): boolean {
  if (target.startsWith("\\\\") || target.startsWith("/Volumes/")) return true;
  const drive = /^([a-z]):/i.exec(target)?.[1];
  return drive !== undefined && networkDrives.has(drive.toUpperCase());
}

let mappedDrives: ReadonlySet<string> = new Set();
let asked: Promise<unknown> | undefined;

/**
 * `isOnNetwork`, with the drive letters Windows maps to network shares. Windows is asked once per
 * process. PowerShell can take seconds to answer, so callers wait for it at most a second. Until it
 * answers, no drive letter counts as a network drive.
 */
export async function isNetworkPath(target: string): Promise<boolean> {
  if (process.platform === "win32") {
    asked ??= Promise.race([askWindowsForNetworkDrives().then((drives) => (mappedDrives = drives)), sleep(1_000, undefined, { ref: false })]);
    await asked;
  }
  return isOnNetwork(target, mappedDrives);
}

/** The letters of the mapped network drives, such as "Z". None when Windows can't say. */
function askWindowsForNetworkDrives(): Promise<Set<string>> {
  const script = "(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=4').DeviceID";
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeout: 10_000, windowsHide: true }, (error, stdout) => {
      if (error) console.error("Kinemate couldn't ask Windows for its network drives:", error);
      resolve(new Set([...stdout.matchAll(/^([A-Z]):/gim)].map((match) => match[1].toUpperCase())));
    });
  });
}
