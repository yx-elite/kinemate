import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CACHE_RECIPE, type ModelFile, type PartsFile, type Shape } from "@kinemate/schema";
import { afterAll, beforeEach } from "vitest";
import { makeLocalJobFolder } from "./local-jobs.ts";

const made: string[] = [];
afterAll(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))));

/** A new empty folder, deleted after the test file. */
export async function tempFolder(label: string): Promise<string> {
  const folder = await mkdtemp(path.join(os.tmpdir(), `km-${label}-`));
  made.push(folder);
  return folder;
}

/**
 * Puts a copy of a run's or a job's folder beside it, as one that a helper that no longer runs left. A copy, because
 * Windows doesn't rename a folder while anything in it is open.
 */
export function leftByCrash(folder: string): Promise<void> {
  return cp(folder, folder.replace(/-[0-9a-f]{12}-/, "-000000000000-"), { recursive: true });
}

const standInTrash = path.resolve(import.meta.dirname, "..", "test", "stand-in-trash.mjs");

/** Each test gets its own settings folder and stand-in trash, never your real ones. */
export function useTempHome(): void {
  beforeEach(async () => {
    const home = await tempFolder("home");
    process.env.KINEMATE_HOME = home;
    process.env.KINEMATE_TRASH = standInTrash;
    process.env.KINEMATE_TRASH_DIR = path.join(home, "trash");
    delete process.env.KINEMATE_TRASH_FAIL;
    delete process.env.KINEMATE_TRASH_FAIL_FILE;
  });
}

/** Every file and folder under `root`, as sorted relative paths. Folders end in "/". */
export async function tree(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .map((entry) => {
      const relative = path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
      return entry.isDirectory() ? `${relative}/` : relative;
    })
    .sort();
}

/** A small STEP file. Different `seed`s give different files. */
export const stepText = (seed: string) => Buffer.from(`ISO-10303-21;\r\nHEADER;\r\n/* ${seed} */\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n`);

/** A part list made from the STEP file `sha256`, which places a box `placed` times and leaves out a sketch. */
export const partsFile = (sha256: string, placed: number): PartsFile => {
  const box: Shape["box"] = [
    [0, 0, 0],
    [10, 10, 10],
  ];
  return {
    format: 1,
    sha256,
    recipe: CACHE_RECIPE,
    units: "mm",
    shapes: { s1: { name: "Box", volume: 1000, area: 600, moments: [16667, 16667, 16667], box, triangles: 0, colour: null, fastener: null } },
    // Each copy sits 100 mm further along X, so two copies are 110 mm long together.
    parts: Array.from({ length: placed }, (_, index) => ({
      path: `Top/Box:${index + 1}`,
      shape: "s1",
      transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100 * index, 0, 0, 1],
      box: [
        [100 * index, 0, 0],
        [100 * index + 10, 10, 10],
      ],
      center: [100 * index + 5, 5, 5],
    })),
    skipped: [{ path: "Top/Sketch:1", why: "no-volume" }],
  };
};

/** A finished model folder on this computer, as the pack step leaves it, made from the STEP file `from`. `bytes` stands for both 3D files. */
export async function finishedModel(from: string, bytes = "g"): Promise<string> {
  const folder = await makeLocalJobFolder();
  const file: ModelFile = {
    format: 1,
    sha256: from,
    recipe: CACHE_RECIPE,
    madeAt: new Date().toISOString(),
    madeBy: { user: "Engineer A", computer: "Computer A" },
    mode: "whole",
    files: { model: bytes.length, far: bytes.length },
    counts: { parts: 1, shapes: 1, triangles: 12, farTriangles: 12 },
    seconds: {},
    peakMemory: 0,
    warnings: [],
  };
  await Promise.all([writeFile(path.join(folder, "model.glb"), bytes), writeFile(path.join(folder, "model-far.glb"), bytes), writeFile(path.join(folder, "model.json"), JSON.stringify(file))]);
  return folder;
}
