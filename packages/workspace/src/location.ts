import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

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

/**
 * True for a folder on a network drive: a Windows share (\\server\share), a Windows drive letter
 * in `networkDrives` (such as "Z"), or a Mac volume under /Volumes/.
 */
export function isOnNetwork(target: string, networkDrives: ReadonlySet<string>): boolean {
  if (target.startsWith("\\\\") || target.startsWith("/Volumes/")) return true;
  const drive = /^([a-z]):/i.exec(target)?.[1];
  return drive !== undefined && networkDrives.has(drive.toUpperCase());
}

let mappedDrives: Promise<Set<string>> | undefined;

/** `isOnNetwork`, with the drive letters Windows maps to network shares. Windows is asked once per process. */
export async function isNetworkPath(target: string): Promise<boolean> {
  mappedDrives ??= process.platform === "win32" ? askWindowsForNetworkDrives() : Promise.resolve(new Set());
  return isOnNetwork(target, await mappedDrives);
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
