import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type AppSettings, DEFAULT_SETTINGS, DEFAULT_VOICE, SettingsChange, USUAL_SHARE } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidFileError } from "./errors.ts";
import { addRecent } from "./recent.ts";
import { deleteSkill, dropProvider, forgetDeleted, loadSettings, saveProvider, saveSettings, saveSkill, settingsFileInUse, settingsPath, skipWelcome, tryLoadSettings, updateSettings } from "./settings-store.ts";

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

  it.each([
    ["welcomed", false],
    ["skills", []],
    ["language", "auto"],
  ] as const)("reads a file saved before Kinemate kept `%s`", async (field, usual) => {
    const older: Partial<AppSettings> = { ...DEFAULT_SETTINGS, theme: "dark" };
    delete older[field];
    await writeFile(settingsPath(), JSON.stringify(older));
    expect(await loadSettings()).toEqual({ ...older, [field]: usual });
  });

  it("keeps skills by name: a second save with one name replaces it, and a delete twice is fine", async () => {
    const savedAt = new Date(0).toISOString();
    await saveSkill({ name: "belts-on-top", hint: "Two belts on top.", savedAt });
    await saveSkill({ name: "stoppers", hint: "The stoppers rise.", savedAt });
    await saveSkill({ name: "belts-on-top", hint: "Two belts on top, pallets back underneath.", savedAt });
    expect((await loadSettings()).skills.map(({ name, hint }) => [name, hint])).toEqual([
      ["stoppers", "The stoppers rise."],
      ["belts-on-top", "Two belts on top, pallets back underneath."],
    ]);
    await deleteSkill("stoppers");
    await deleteSkill("stoppers");
    expect((await loadSettings()).skills.map((skill) => skill.name)).toEqual(["belts-on-top"]);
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

  it("drops the AI only when the one chosen at that moment matches, so a newer choice stays", async () => {
    await saveProvider({ kind: "api-key" });
    // Another window chooses Codex before the drop is judged.
    const chosen = saveProvider({ kind: "codex" });
    const dropped = dropProvider((kind) => kind === "api-key");
    await Promise.all([chosen, dropped]);
    expect((await loadSettings()).provider).toEqual({ kind: "codex" });

    await saveProvider({ kind: "api-key" });
    await dropProvider((kind) => kind === "api-key");
    expect((await loadSettings()).provider).toBeNull();
  });

  it("keeps your profile, and an old file without one has none", async () => {
    expect((await loadSettings()).profile).toBeUndefined();
    const profile = { name: "Ana Lim", picture: { seed: "a1b2c3d4", colour: 3 } };
    await saveSettings({ profile });
    await saveSettings({ theme: "dark" });
    expect(await loadSettings()).toMatchObject({ profile, theme: "dark" });
  });

  it("changes only the fields a screen sends, as the helper reads them, and leaves the rest as saved", async () => {
    await saveSettings(SettingsChange.parse({ spendingLimitUsd: 5 }));
    await saveSettings(SettingsChange.parse({ spendingLimitOn: false }));
    await saveSettings(SettingsChange.parse({ theme: "dark" }));
    expect(await loadSettings()).toMatchObject({ spendingLimitUsd: 5, spendingLimitOn: false, theme: "dark" });
  });

  it("asks before Kinora changes the motion unless you turned it off, and an old file asks", async () => {
    expect(await loadSettings()).toMatchObject({ askBeforeChange: true });
    await saveSettings(SettingsChange.parse({ askBeforeChange: false }));
    await saveSettings(SettingsChange.parse({ theme: "light" }));
    expect(await loadSettings()).toMatchObject({ askBeforeChange: false, theme: "light" });
  });

  it("keeps the Display switches when another setting changes, and an old file has their defaults", async () => {
    expect(await loadSettings()).toMatchObject({ seeThrough: true, floorGrid: true, counters: { fps: false, draws: false, triangles: false } });
    const counters = { fps: true, draws: false, triangles: true };
    await saveSettings(SettingsChange.parse({ seeThrough: false, floorGrid: false, counters }));
    // What a screen sends goes through SettingsChange, which must not fill in the defaults.
    await saveSettings(SettingsChange.parse({ theme: "dark" }));
    expect(await loadSettings()).toMatchObject({ seeThrough: false, floorGrid: false, counters, theme: "dark" });
  });

  it("reads a file saved before one of a group's fields was there, and keeps the rest of the group", async () => {
    const { watermark: _, ...share } = { ...USUAL_SHARE, motion: false };
    const { on: __, ...voice } = { ...DEFAULT_VOICE, language: "de" };
    await writeFile(settingsPath(), JSON.stringify({ ...DEFAULT_SETTINGS, share, voice }));
    expect(await loadSettings()).toMatchObject({ share: { watermark: true, motion: false }, voice: { on: true, language: "de" } });
  });

  it("keeps every change when several are made at once", async () => {
    await Promise.all([saveSettings({ theme: "dark" }), saveProvider({ kind: "claude-code" }), addRecent(randomUUID(), "/machines/a"), addRecent(randomUUID(), "/machines/b")]);
    const saved = await loadSettings();
    expect(saved).toMatchObject({ theme: "dark", provider: { kind: "claude-code" }, welcomed: true });
    expect(saved.recentWorkspaces.map((entry) => entry.path).sort()).toEqual(["/machines/a", "/machines/b"]);
  });

  it("still saves the next change after one fails", async () => {
    const failed = updateSettings(() => {
      throw new Error("no");
    });
    const [first, second] = await Promise.allSettled([failed, saveSettings({ theme: "dark" })]);
    expect(first.status).toBe("rejected");
    expect(second.status).toBe("fulfilled");
    expect((await loadSettings()).theme).toBe("dark");
  });

  it("keeps each pin when two windows each pin another module, and takes off only the one you name", async () => {
    const pin = (id: string, on: boolean) => saveSettings(SettingsChange.parse({ pin: { id, on } }));
    await Promise.all([pin("line/infeed", true), pin("line/gripper", true)]);
    await pin("line/infeed", true);
    expect((await loadSettings()).pinned.toSorted()).toEqual(["line/gripper", "line/infeed"]);
    await pin("line/infeed", false);
    expect((await loadSettings()).pinned).toEqual(["line/gripper"]);
  });

  it("forgets the pins of what was deleted, a workspace's with those of its modules, and no others", async () => {
    for (const id of ["line", "line/infeed", "line/infeed-2", "line-2"]) await saveSettings({ pin: { id, on: true } });
    await forgetDeleted("line/infeed");
    expect((await loadSettings()).pinned).toEqual(["line", "line/infeed-2", "line-2"]);
    await forgetDeleted("line");
    expect((await loadSettings()).pinned).toEqual(["line-2"]);
  });

  it("keeps each AI's model when two windows each save another AI's", async () => {
    await Promise.all([saveSettings({ models: { "claude-code": "claude-haiku-4-5" } }), saveSettings({ models: { codex: "gpt-5.5" } })]);
    expect((await loadSettings()).models).toEqual({ "claude-code": "claude-haiku-4-5", codex: "gpt-5.5" });
  });

  it("caches frozen settings by file stamp, invalidates on save, and never caches errors", async () => {
    await saveSettings({ theme: "dark" });
    const first = await loadSettings();
    const second = await loadSettings();
    expect(first).toBe(second);
    expect(Object.isFrozen(first)).toBe(true);

    await saveSettings({ theme: "light" });
    const third = await loadSettings();
    expect(third).not.toBe(first);
    expect(third.theme).toBe("light");

    await writeFile(settingsPath(), "{ broken");
    expect(await tryLoadSettings()).toBeInstanceOf(InvalidFileError);
    await writeFile(settingsPath(), JSON.stringify({ ...DEFAULT_SETTINGS, theme: "dark" }));
    expect((await loadSettings()).theme).toBe("dark");
  });
});

describe("settings a newer Kinemate saved, after you went back to this one", () => {
  const NEWER = JSON.stringify({ format: 2, theme: { name: "dark", from: "sunset" }, pinned: ["line"] });
  const beside = () => path.join(process.env.KINEMATE_HOME!, "settings.format-1.json");
  const files = async () => (await readdir(process.env.KINEMATE_HOME!)).sort();

  it("are never touched: this Kinemate starts as new, and keeps its own beside them", async () => {
    await writeFile(settingsPath(), NEWER);
    expect(await tryLoadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await settingsFileInUse()).toBe(beside());
    // Looking alone makes no file.
    expect(await files()).toEqual(["settings.json"]);

    await saveSettings({ theme: "light" });
    await Promise.all([addRecent(randomUUID(), "/work/Line A.kinemate"), saveSettings({ pin: { id: "cell", on: true } })]);
    expect(await loadSettings()).toMatchObject({ theme: "light", pinned: ["cell"], recentWorkspaces: [{ path: "/work/Line A.kinemate" }] });
    expect(await readFile(settingsPath(), "utf8")).toBe(NEWER);
    expect(await files()).toEqual(["settings.format-1.json", "settings.json"]);
  });

  it("start from what this Kinemate can read of them, when they say it reads them right", async () => {
    await writeFile(settingsPath(), JSON.stringify({ ...DEFAULT_SETTINGS, theme: "dark", format: 2, readableFrom: 1, floors: 3 }));
    expect((await loadSettings()).theme).toBe("dark");
    await saveSettings({ textSize: "larger" });
    expect(await loadSettings()).toMatchObject({ theme: "dark", textSize: "larger" });
    expect(JSON.parse(await readFile(beside(), "utf8"))).toEqual({ ...DEFAULT_SETTINGS, theme: "dark", textSize: "larger" });
    expect(JSON.parse(await readFile(settingsPath(), "utf8"))).toMatchObject({ format: 2, floors: 3 });
  });

  it("take over as soon as they come, and this Kinemate's own count again once they are gone", async () => {
    await saveSettings({ theme: "light" });
    const own = await readFile(settingsPath(), "utf8");
    expect((await loadSettings()).theme).toBe("light");
    await writeFile(settingsPath(), NEWER);
    expect((await loadSettings()).theme).toBe(DEFAULT_SETTINGS.theme);
    await writeFile(settingsPath(), own);
    expect((await loadSettings()).theme).toBe("light");
    expect(await settingsFileInUse()).toBe(settingsPath());
  });

  it("are not a damaged file, which still says so and is never written over", async () => {
    await writeFile(settingsPath(), "{ broken");
    await expect(saveSettings({ theme: "dark" })).rejects.toBeInstanceOf(InvalidFileError);
    expect(await files()).toEqual(["settings.json"]);
  });
});
