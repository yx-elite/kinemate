import { OldLookFile, PlacementFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";

/**
 * How a module's machine stands: its placement.json, or nothing chosen when it has none. Anyone can
 * read it. A module from before placement.json may have its up axis in look.json: that counts
 * until the builder saves a placement.
 */
export async function readPlacement(root: string, moduleId: string): Promise<PlacementFile> {
  const paths = modulePaths(root, moduleId);
  const file = await readJson(paths.placement, PlacementFile);
  if (file) return file;
  const old = await readJson(paths.look, OldLookFile);
  return old?.up ? { format: 1, up: old.up } : { format: 1 };
}

/** Saves the module's placement.json, for its builder. Fails with `LockLostError` when someone took over, and then nothing is written. */
export async function savePlacement(held: HeldLock, file: PlacementFile): Promise<void> {
  await assertStillMine(held);
  await writeJsonSafely(modulePaths(held.root, held.moduleId).placement, PlacementFile, file);
}

/**
 * Moves the up axis that an older look.json holds into a new placement.json, before look.json is
 * written again without it. A module that has placement.json has nothing to move.
 */
export async function keepOldUp(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  if (await readJson(paths.placement, PlacementFile)) return;
  const placement = await readPlacement(held.root, held.moduleId);
  if (placement.up) await writeJsonSafely(paths.placement, PlacementFile, placement);
}
