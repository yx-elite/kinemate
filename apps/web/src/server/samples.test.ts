import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { LibraryList, OpenedSample } from "@kinemate/schema";
import { setLocale } from "@kinemate/words";
import { localDataFolder, loadSettings } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openSampleIn, pictureOf, removeDownload, sampleStates, startSample } from "./samples";

// What the screens hear of the samples. The downloads themselves are tested in packages/library.

const LIST = "http://127.0.0.1:1/list.json";
const lists = path.resolve(import.meta.dirname, "../../../../packages/library/test");
let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-samples-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("KINEMATE_LIBRARY", LIST);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  setLocale("en");
  await rm(home, { recursive: true, force: true });
});

/** Gives this computer a list it read a moment ago, changed by `change`. Nothing answers at its address now. */
async function hasList(name: string, change: (list: LibraryList) => void = () => {}) {
  const list = JSON.parse(await readFile(path.join(lists, name), "utf8"));
  change(list);
  await mkdir(path.join(localDataFolder(), "library"), { recursive: true });
  await writeFile(path.join(localDataFolder(), "library/list.json"), JSON.stringify({ format: 1, from: LIST, askedAt: new Date().toISOString(), list }));
}
/** Puts an edition of a sample on this computer, with a motion or none. */
async function isHere(id: string, edition = 1, motion = false) {
  const folder = path.join(localDataFolder(), "library/samples", id, String(edition));
  await mkdir(path.join(folder, "module"), { recursive: true });
  await writeFile(path.join(folder, "module/current.json"), JSON.stringify({ edition }));
  if (motion) await writeFile(path.join(folder, "module/motion.json"), "{}");
}

it("knows no machines when the list was never read", async () => {
  expect(await sampleStates()).toEqual({ samples: [], offline: true });
});

it("offers the one machine of a list from the days of 0.1.0, with the guide on it", async () => {
  await hasList("list-as-in-0.1.0.json");
  const { samples, offline } = await sampleStates();
  expect(offline).toBe(false);
  expect(samples).toEqual([expect.objectContaining({ id: "palletizing-cell", name: "Palletizing cell", guide: true, tags: [], here: false, update: false, size: 30_043_118 })]);
  expect(samples[0].about ?? samples[0].picture ?? samples[0].motions).toBeUndefined();
});

it("says what each machine is in the language of the app, and the guide runs on one only", async () => {
  await hasList("list-with-three.json", ({ items, tags }) => {
    tags!.has = tags!.has.filter(({ id }) => id !== "conveyor");
    delete items[2].about!["zh-CN"];
  });
  const { samples } = await sampleStates();
  expect(samples.map(({ id, guide, motions }) => [id, guide, motions])).toEqual([
    ["palletizing-cell", true, undefined],
    ["rotary-assembly", false, 3],
    ["telescopic-amr", false, 1],
  ]);
  // A tag the list has no name for is left out.
  expect(samples[1].tags.map(({ name }) => name)).toEqual(["Machine", "Assembly", "Rotary table"]);

  setLocale("zh-CN");
  const chinese = (await sampleStates()).samples;
  expect(chinese[1]).toMatchObject({ name: "转盘装配设备", about: "每 4.5 秒装配一个调压阀" });
  expect(chinese[1].tags.map(({ name }) => name)).toEqual(["单机", "装配", "转盘"]);
  // A text with no Chinese shows in English.
  expect(chinese[2].about).toBe("Lifts pallets into low racks");
});

it("starts the guide on its own machine only, and opens another with its motion", async () => {
  await hasList("list-with-three.json");
  await Promise.all([isHere("rotary-assembly", 1, true), isHere("palletizing-cell")]);
  const work = path.join(home, "work");
  await mkdir(work);

  const other = await openSampleIn("rotary-assembly", work);
  expect(other).toEqual({ workspaceId: expect.any(String), moduleId: expect.any(String), motion: true });
  expect((await loadSettings()).guide).toBeNull();

  const guided: OpenedSample = await openSampleIn("palletizing-cell", work);
  expect(guided).toMatchObject({ motion: false, guide: { sample: "palletizing-cell", workspaceId: guided.workspaceId, done: [] } });
  expect((await loadSettings()).guide).toEqual(guided.guide);
  expect((await readdir(work)).sort()).toEqual(["Palletizing cell.kinemate", "Rotary assembly machine.kinemate"]);
});

it("offers a newer edition, and opens the one that is here until then", async () => {
  await hasList("list-with-three.json", ({ items }) => void (items[1].edition = 2));
  await isHere("rotary-assembly", 1);
  expect((await sampleStates()).samples[1]).toMatchObject({ edition: 2, here: false, update: true });
  const work = path.join(home, "work");
  await mkdir(work);
  // The list says the newer edition has motions. The one that opens has none.
  const { moduleId, motion } = await openSampleIn("rotary-assembly", work);
  expect(motion).toBe(false);
  expect(JSON.parse(await readFile(path.join(work, "Rotary assembly machine.kinemate/modules", moduleId, "current.json"), "utf8"))).toEqual({ edition: 1 });

  await removeDownload("rotary-assembly");
  expect((await sampleStates()).samples[1]).toMatchObject({ here: false, update: false });
  expect(await readdir(work)).toHaveLength(1);
});

it("opens an edition newer than the list says, and never offers the older one", async () => {
  await hasList("list-with-three.json", ({ items }) => void (items[1].edition = 2));
  await isHere("rotary-assembly", 3);
  expect((await sampleStates()).samples[1]).toMatchObject({ edition: 2, here: true, update: false });
  const work = path.join(home, "work");
  await mkdir(work);
  const { moduleId } = await openSampleIn("rotary-assembly", work);
  expect(JSON.parse(await readFile(path.join(work, "Rotary assembly machine.kinemate/modules", moduleId, "current.json"), "utf8"))).toEqual({ edition: 3 });
});

it("names a picture anew when only the dark one changed, and knows the name of the one from before", async () => {
  const dark = "9".repeat(64);
  await hasList("list-with-three.json");
  const before = (await sampleStates()).samples[1].picture!;
  await hasList("list-with-three.json", ({ items }) => void (items[1].picture!.dark.sha256 = dark));
  const now = (await sampleStates()).samples[1].picture!;
  expect(now).not.toBe(before);
  const kept = path.join(localDataFolder(), "library/pictures");
  await mkdir(kept, { recursive: true });
  await writeFile(path.join(kept, `${dark}.webp`), "dark");
  expect(await pictureOf("rotary-assembly", "dark", now)).toEqual({ picture: Buffer.from("dark"), same: true });
  expect(await pictureOf("rotary-assembly", "dark", before)).toMatchObject({ same: false });
});

it("says how much room a download needs when the disk has too little, and why one failed", async () => {
  const at = { url: "http://127.0.0.1:1/a.zip", size: 1_000_000, sha256: "a".repeat(64) };
  await hasList("list-with-three.json", ({ items }) => {
    items[1].zip = { ...at, unpacked: 9e15 };
    items[2].zip = { ...at, unpacked: 1_000_000 };
  });
  await Promise.all([startSample("rotary-assembly"), startSample("telescopic-amr")]);
  await vi.waitFor(async () => expect((await sampleStates()).samples.map(({ done }) => done)).toEqual([null, null, null]));
  const [, full, away] = (await sampleStates()).samples;
  expect(full.problem).toMatch(/^Not enough space on the disk\. It needs 9,000,000 GB, and [\d.,]+ GB is free\.$/);
  expect(away.problem).toContain("can't reach the download");
});

it("knows no machine and no picture that the list doesn't have", async () => {
  await hasList("list-as-in-0.1.0.json");
  await expect(startSample("rotary-assembly")).rejects.toThrow();
  expect(await pictureOf("palletizing-cell", "light", "")).toBeNull();
  await expect(pictureOf("rotary-assembly", "light", "")).rejects.toThrow();
});
