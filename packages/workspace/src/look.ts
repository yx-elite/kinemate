import { asLookFile, cyclesOf, EMPTY_MOTION, keptTours, LookFile } from "@kinemate/schema";
import { assertStillMine, type HeldLock, writeAsBuilder } from "./lock/lock.ts";
import { lookIn, motionIn, settleFor } from "./machine.ts";
import { modulePaths } from "./paths.ts";
import { keepOldUp } from "./placement.ts";

/** How a module is shown: its look.json, or nothing chosen when it has none. Anyone can read it. */
export function readLook(root: string, moduleId: string): Promise<LookFile> {
  return lookIn(modulePaths(root, moduleId));
}

/**
 * Changes the module's look.json, for its builder: `change` gets what is saved and hands back what
 * to save. Changed tours are kept for the cycles the module has at that moment (`keptTours`), so one of a cycle that is gone goes too, and one of a
 * cycle made just before stays. `madeOn` is the switch its page showed (`switchMark`). Fails with `LockLostError` when someone took over,
 * and with `ModuleSwitchedError` when the module was switched since, and then nothing is written.
 */
export async function changeLook(held: HeldLock, change: (look: LookFile) => LookFile, madeOn?: string): Promise<LookFile> {
  await assertStillMine(held);
  await settleFor(held, madeOn);
  const saved = await readLook(held.root, held.moduleId);
  const changed = change(saved);
  const there = changed.tours && changed.tours !== saved.tours ? cyclesOf((await motionIn(modulePaths(held.root, held.moduleId))) ?? EMPTY_MOTION).map(({ id }) => id) : undefined;
  const next = asLookFile(there ? { ...changed, tours: keptTours(changed.tours!, there) } : changed);
  await keepOldUp(held);
  await writeAsBuilder(held, modulePaths(held.root, held.moduleId).look, LookFile, next);
  return next;
}
