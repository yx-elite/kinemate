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

/** True for a folder on a network drive: a Windows share (\\server\share) or a Mac volume under /Volumes/. */
export function isNetworkPath(target: string): boolean {
  return target.startsWith("\\\\") || target.startsWith("/Volumes/");
}
