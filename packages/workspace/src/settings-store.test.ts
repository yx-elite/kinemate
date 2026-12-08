import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_SETTINGS } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidFileError } from "./errors.ts";
import { loadSettings, saveProvider, saveSettings, settingsPath, skipWelcome, tryLoadSettings } from "./settings-store.ts";

beforeEach(async () => {
  process.env.KINEMATE_HOME = await mkdtemp(path.join(os.tmpdir(), "km-home-"));
});

describe("settings store", () => {
  it("gives the defaults before anything is saved", async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps a change after loading again", async () => {
    await saveSettings({ theme: "dark" });
    expect((await loadSettings()).theme).toBe("dark");
    expect(settingsPath()).toBe(path.join(process.env.KINEMATE_HOME!, "settings.json"));
  });

  it("hands back a broken file as an error a screen can show", async () => {
    await writeFile(settingsPath(), "{ broken");
    expect(await tryLoadSettings()).toBeInstanceOf(InvalidFileError);
  });

  it("reads a file saved before Kinemate had a welcome page", async () => {
    const { welcomed: _, ...older } = { ...DEFAULT_SETTINGS, theme: "dark" as const };
    await writeFile(settingsPath(), JSON.stringify(older));
    expect(await loadSettings()).toEqual({ ...older, welcomed: false });
  });

  it("marks the welcome page done when a provider is chosen or set up later", async () => {
    await saveProvider({ kind: "claude-code" });
    expect(await loadSettings()).toMatchObject({ provider: { kind: "claude-code" }, welcomed: true });

    await saveProvider(null);
    expect(await loadSettings()).toMatchObject({ provider: null, welcomed: true });

    await writeFile(settingsPath(), JSON.stringify(DEFAULT_SETTINGS));
    await skipWelcome();
    expect(await loadSettings()).toMatchObject({ provider: null, welcomed: true });
  });

  it("keeps your profile, and an old file without one has none", async () => {
    expect((await loadSettings()).profile).toBeUndefined();
    const profile = { name: "Ana Lim", picture: { seed: "a1b2c3d4", colour: 3 } };
    await saveSettings({ profile });
    await saveSettings({ theme: "dark" });
    expect(await loadSettings()).toMatchObject({ profile, theme: "dark" });
  });
});
