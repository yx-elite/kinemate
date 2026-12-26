import { PlacementFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { type HeldLock, writeAsBuilder } from "./lock/lock.ts";
import { placementIn, settleFor } from "./machine.ts";
import { modulePaths } from "./paths.ts";

/**
 * How a module's machine stands: its placement.json, or nothing chosen when it has none. Anyone can
 * read it. A module from before placement.json may have its up axis in look.json: that counts
 * until the builder saves a placement.
 */
export function readPlacement(root: string, moduleId: string): Promise<PlacementFile> {
  return placementIn(modulePaths(root, moduleId));
}

/**
 * Saves the module's placement.json, for its builder. `madeOn` is the switch its page showed (`switchMark`).
 * Fails with `LockLostError` when someone took over, and with `ModuleSwitchedError` when the module was
 * switched since, and then nothing is written.
 */
export async function savePlacement(held: HeldLock, file: PlacementFile, madeOn?: string): Promise<void> {
  await settleFor(held, madeOn);
  await writeAsBuilder(held, modulePaths(held.root, held.moduleId).placement, PlacementFile, file);
}

/**
 * Moves the up axis that an older look.json holds into a new placement.json, before look.json is
 * written again without it. A module that has placement.json has nothing to move.
 */
export async function keepOldUp(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  if (await readJson(paths.placement, PlacementFile)) return;
  const placement = await readPlacement(held.root, held.moduleId);
  if (placement.up) await writeAsBuilder(held, paths.placement, PlacementFile, placement);
}
