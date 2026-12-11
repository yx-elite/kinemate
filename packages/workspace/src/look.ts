import { LookFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";
import { keepOldUp } from "./placement.ts";

/** What nobody has chosen yet: a module without look.json. */
const NOTHING_CHOSEN: LookFile = { format: 1 };

/** How a module is shown: its look.json, or nothing chosen when it has none. Anyone can read it. */
export async function readLook(root: string, moduleId: string): Promise<LookFile> {
  return (await readJson(modulePaths(root, moduleId).look, LookFile)) ?? NOTHING_CHOSEN;
}

/**
 * Changes the module's look.json, for its builder: `change` gets what is saved and hands back what
 * to save. Fails with `LockLostError` when someone took over, and then nothing is written.
 */
export async function changeLook(held: HeldLock, change: (look: LookFile) => LookFile): Promise<LookFile> {
  const next = change(await readLook(held.root, held.moduleId));
  await assertStillMine(held);
  await keepOldUp(held);
  await writeJsonSafely(modulePaths(held.root, held.moduleId).look, LookFile, next);
  return next;
}
