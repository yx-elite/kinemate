import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION, ModuleFile } from "@kinemate/schema";
import { beforeEach, expect, test, vi } from "vitest";
import { type ModelFileName, publishCache, publishModel } from "./cache.ts";
import { ModelNotReadyError, NoSourceRevisionError, StillChangingError, VersionNotFoundError } from "./errors.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import type { HeldLock } from "./lock/lock.ts";
import { takeLock } from "./lock/take-lock.ts";
import { changeLook } from "./look.ts";
import * as machines from "./machine.ts";
import { saveMotion } from "./motion.ts";
import { openMachine } from "./open-machine.ts";
import { modulePaths } from "./paths.ts";
import { savePlacement } from "./placement.ts";
import { importStep } from "./revisions.ts";
import { finishedModel, partsFile, stepText, tempFolder, useTempHome } from "./test-helpers.ts";
import { saveVersion } from "./versions.ts";

useTempHome();
// Real by default: one test makes the builder change the module between two reads.
vi.mock("./machine.ts", { spy: true });

let root: string;
let held: HeldLock;

/** Imports a STEP file and finishes its 3D model, whose bytes are `model`. */
async function importMachine(model: string): Promise<void> {
  const { id, sha256 } = (await importStep(held, { name: `${model}.step`, body: Readable.from([stepText(model)]) })).revision;
  await publishCache(held, id, "parts", partsFile(sha256, 2));
  await publishModel(held, id, await finishedModel(sha256, model));
}
const open = async (version: string | null = null, file: ModelFileName = "model.glb") => {
  const { model, ...machine } = await openMachine(root, "infeed", version, file);
  return { ...machine, model: new TextDecoder().decode(model) };
};
const cycle = (target: number) => ({ ...EMPTY_MOTION, target });

beforeEach(async () => {
  const { readMachine } = await vi.importActual<typeof machines>("./machine.ts");
  vi.mocked(machines.readMachine).mockReset().mockImplementation(readMachine);
  root = await tempFolder("open-machine");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  held = await takeLock(root, "infeed");
  await writeJsonSafely(modulePaths(root, "infeed").file, ModuleFile, { format: 1, id: "infeed", name: "Infeed", kind: "module", createdAt: "2026-12-22T09:00:00Z", createdBy: { user: "Engineer A", computer: "Computer A" } });
});

test("a saved version keeps its own machine after everything about the module changed", async () => {
  await importMachine("model A");
  await saveMotion(held, cycle(6));
  await changeLook(held, (look) => ({ ...look, light: { scene: "lab" } }));
  await savePlacement(held, { format: 1, up: "y" });
  await saveVersion(held);

  await importMachine("model B");
  await saveMotion(held, cycle(8));
  await changeLook(held, (look) => ({ ...look, light: { scene: "hall" }, fasteners: { Box: true } }));
  await savePlacement(held, { format: 1, up: "z" });

  const boxes = ["Top/Box:1", "Top/Box:2"];
  expect(await open("v001")).toMatchObject({ name: "Infeed", revision: "rev01", model: "model A", placement: { up: "y", front: "+z" }, fasteners: [], machine: { motion: { target: 6 }, look: { light: { scene: "lab" } } } });
  expect(await open()).toMatchObject({ revision: "rev02", model: "model B", placement: { up: "z", front: "-y" }, fasteners: boxes, machine: { motion: { target: 8 }, look: { light: { scene: "hall" } } } });
});

test("says which version keeps the machine it opened: the one asked for, or the one the module is just like now", async () => {
  await importMachine("model A");
  await saveMotion(held, cycle(6));
  expect((await open()).version).toBeUndefined();
  await saveVersion(held);
  expect((await open()).version).toBe("v001");
  await saveMotion(held, cycle(8));
  expect((await open()).version).toBeUndefined();
  expect((await open("v001")).version).toBe("v001");
});

test("a version from before Kinemate kept the motion never borrows today's", async () => {
  await importMachine("model A");
  await saveVersion(held);
  const { folder, file, motion, look, placement } = modulePaths(root, "infeed").version("v001");
  const { full: _, ...old } = JSON.parse(await readFile(file, "utf8"));
  await writeFile(path.join(folder, "version.json"), JSON.stringify(old));
  await Promise.all([motion, look, placement].map((kept) => rm(kept, { force: true })));
  await saveMotion(held, cycle(8));
  expect((await open("v001")).machine.motion).toBeNull();
});

test("a change between two reads is read again, so the motion and the look belong together", async () => {
  await importMachine("model A");
  await saveMotion(held, cycle(6));
  const { readMachine } = await vi.importActual<typeof machines>("./machine.ts");
  vi.mocked(machines.readMachine).mockImplementationOnce(async (files) => {
    const before = await readMachine(files);
    await saveMotion(held, cycle(8));
    return before;
  });
  expect((await open()).machine.motion).toMatchObject({ target: 8 });
});

test("a module that never stops changing is not shared half and half", async () => {
  await importMachine("model A");
  let target = 1;
  vi.mocked(machines.readMachine).mockImplementation(async () => ({ motion: cycle(target++), look: { format: 1 }, placement: { format: 1 } }));
  await expect(open()).rejects.toThrow(StillChangingError);
});

test("says why there is nothing to share yet", async () => {
  await expect(open()).rejects.toThrow(NoSourceRevisionError);
  await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) });
  await expect(open()).rejects.toThrow(ModelNotReadyError);
  await expect(open("v009")).rejects.toThrow(VersionNotFoundError);
});

test("gives the simpler model for a smaller file", async () => {
  const { id, sha256 } = (await importStep(held, { name: "b.step", body: Readable.from([stepText("b")]) })).revision;
  await publishCache(held, id, "parts", partsFile(sha256, 2));
  const folder = await finishedModel(sha256, "full");
  await writeFile(path.join(folder, "model-far.glb"), "less");
  await publishModel(held, id, folder);
  expect([(await open()).model, (await open(null, "model-far.glb")).model]).toEqual(["full", "less"]);
});
