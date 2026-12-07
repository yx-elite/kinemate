import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_SETTINGS } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidFileError } from "./errors.ts";
import { loadSettings, saveSettings, settingsPath, tryLoadSettings } from "./settings-store.ts";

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
});
