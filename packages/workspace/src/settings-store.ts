import os from "node:os";
import path from "node:path";
import { AppSettings, DEFAULT_SETTINGS, type SettingsChange } from "@kinemate/schema";
import { catchKinemateError, type KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";

/** Where settings.json lives. Tests set KINEMATE_HOME to use another folder. */
export function settingsPath(): string {
  return path.join(settingsFolder(), "settings.json");
}

function settingsFolder(): string {
  if (process.env.KINEMATE_HOME) return process.env.KINEMATE_HOME;
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Kinemate");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "Kinemate");
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "Kinemate");
}

export async function loadSettings(): Promise<AppSettings> {
  return (await readJson(settingsPath(), AppSettings)) ?? DEFAULT_SETTINGS;
}

/** Like `loadSettings`, but a broken or newer file comes back as the error, so a screen can explain it. */
export function tryLoadSettings(): Promise<AppSettings | KinemateError> {
  return catchKinemateError(loadSettings());
}

/** Reads the settings, changes them with `change`, and saves the result. */
export async function updateSettings(change: (settings: AppSettings) => AppSettings): Promise<AppSettings> {
  const next = change(await loadSettings());
  await writeJsonSafely(settingsPath(), AppSettings, next);
  return next;
}

export function saveSettings(change: SettingsChange): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, ...change }));
}
