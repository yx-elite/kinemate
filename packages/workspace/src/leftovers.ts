import { removeUnfinished } from "./fs/numbered-folders.ts";
import type { HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";
import { removeImportLeftovers } from "./revisions.ts";
import { versionsIn } from "./versions.ts";

/**
 * Deletes what cancelled or crashed imports and saves left in a module. Only the builder imports and
 * saves, so call it right after you become the builder: then nobody else can still be writing.
 */
export async function cleanLeftovers(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await Promise.all([removeImportLeftovers(paths), removeUnfinished(versionsIn(paths))]);
}
