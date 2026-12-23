import os from "node:os";
import path from "node:path";
import { AppSettings, DEFAULT_SETTINGS, type Provider, type ProviderKind, type SettingsChange, type Skill, type VoiceChange, withPin } from "@kinemate/schema";
import { catchKinemateError, type KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";

/** Where settings.json lives. Tests set KINEMATE_HOME to use another folder. An empty variable counts as not set. */
export function settingsPath(): string {
  return path.join(settingsFolder(), "settings.json");
}

/** The folder of settings.json, which also holds this computer's usage file and chats. */
export function settingsFolder(): string {
  if (process.env.KINEMATE_HOME) return process.env.KINEMATE_HOME;
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Kinemate");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "Kinemate");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Kinemate");
}

export async function loadSettings(): Promise<AppSettings> {
  return (await readJson(settingsPath(), AppSettings)) ?? DEFAULT_SETTINGS;
}

/** Like `loadSettings`, but a broken or newer file comes back as the error, so a screen can explain it. */
export function tryLoadSettings(): Promise<AppSettings | KinemateError> {
  return catchKinemateError(loadSettings());
}

const LINE = Symbol.for("kinemate.settings");

/**
 * Reads the settings, changes them with `change`, and saves the result. Changes wait in one line and
 * run one after another, so two made at once both stay: a page that opens a workspace adds it to
 * the recent list while another request may be saving a setting. The line lives on globalThis,
 * because Next.js may load this file more than once.
 */
export function updateSettings(change: (settings: AppSettings) => AppSettings): Promise<AppSettings> {
  const store = globalThis as { [LINE]?: Promise<unknown> };
  const saved = (store[LINE] ?? Promise.resolve()).then(async () => {
    const next = change(await loadSettings());
    await writeJsonSafely(settingsPath(), AppSettings, next);
    return next;
  });
  // A change that fails must not stop the ones behind it.
  store[LINE] = saved.catch(() => undefined);
  return saved;
}

/** Changes the fields sent and keeps the rest. `models` is kept per AI and `pin` changes one pin, so a window never drops what another one chose. */
export function saveSettings({ pin, ...change }: SettingsChange): Promise<AppSettings> {
  return updateSettings((settings) => ({
    ...settings,
    ...change,
    ...(change.models && { models: { ...settings.models, ...change.models } }),
    ...(pin && { pinned: withPin(settings.pinned, pin) }),
  }));
}

/** Takes the pins of a deleted workspace or module (`pinOf`) off, so one made later with the same name doesn't stand first by itself. */
export function forgetPins(id: string): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, pinned: settings.pinned.filter((pin) => pin !== id && !pin.startsWith(`${id}/`)) }));
}

/** Changes some voice settings and keeps the rest, such as the model chosen once a download ends. */
export function saveVoice(change: VoiceChange): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, voice: { ...settings.voice, ...change } }));
}

/** Saves a skill, in place of one with the same name. */
export function saveSkill(skill: Skill): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, skills: [...settings.skills.filter((kept) => kept.name !== skill.name), skill] }));
}

/** Deletes the skill with this name. Deleting one that is gone already changes nothing. */
export function deleteSkill(name: string): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, skills: settings.skills.filter((kept) => kept.name !== name) }));
}

/** Saves how Kinemate talks to the AI. `null` means not chosen. Either way, the welcome page is done. */
export function saveProvider(provider: Provider | null): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, provider, welcomed: true }));
}

/**
 * Sets the AI back to not chosen when `drop` says so of the one chosen now. It reads the choice in the
 * line of changes, so an AI chosen meanwhile, such as in another window, is judged, not an older one.
 */
export function dropProvider(drop: (kind: ProviderKind) => boolean): Promise<AppSettings> {
  return updateSettings((settings) => (settings.provider && drop(settings.provider.kind) ? { ...settings, provider: null } : settings));
}

/** "Set up later": the welcome page is done, and the AI stays not chosen. */
export function skipWelcome(): Promise<AppSettings> {
  return updateSettings((settings) => ({ ...settings, welcomed: true }));
}
