import { draftOf, guessUp, type SaveResult, type UpdateAnswers } from "@kinemate/schema";
import { currentRevision, type HeldLock, listProposals, type Machine, ModelNotReadyError, modulePaths, NoSourceRevisionError, readCache, readMachine, readRevision, RevisionNotFoundError, StillChangingError, switchMark, updateRevision } from "@kinemate/workspace";
import { type KeptWork, keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";

/** How often a preview is worked out again when the module was switched meanwhile. */
const TRIES = 3;

/**
 * What the work of a module becomes on revision `id`, as `keepWork` says it: the questions, what else
 * changed, and the files. `draft` says whether a draft of Kinora's waits to be accepted, which the update ends:
 * only the accepted motion is carried over. Nothing is saved, so anyone can look. Fails with
 * `ModelNotReadyError` until both revisions are processed.
 */
export async function previewUpdate(root: string, moduleId: string, id: string, answers?: UpdateAnswers): Promise<KeptWork & { draft: boolean }> {
  for (let tries = 0; tries < TRIES; tries++) {
    const on = await switchMark(root, moduleId);
    const [keep, machine, [newest]] = await Promise.all([keeper(root, moduleId, id), readMachine(modulePaths(root, moduleId)), listProposals(root, moduleId)]);
    // A restore in between: the parts could be from before it and the work from after.
    if ((await switchMark(root, moduleId)) === on) return { ...keep(machine, answers), draft: draftOf(machine.motion, newest) !== null };
  }
  throw new StillChangingError();
}

/**
 * Puts the module on revision `id` with its work carried over by these `answers`, for its builder. The work
 * is read again first, so a change made since the preview is in it. Gives the version that keeps the work
 * from before. See `updateRevision`.
 */
export async function updateModule(held: HeldLock, id: string, answers?: UpdateAnswers): Promise<SaveResult> {
  const keep = await keeper(held.root, held.moduleId, id);
  return updateRevision(held, id, (machine) => keep(machine, answers).machine);
}

/** Matches the revision the module is on with revision `id`. It takes a moment even for 10,000 parts, so it is not kept. */
async function keeper(root: string, moduleId: string, id: string): Promise<(machine: Machine, answers?: UpdateAnswers) => KeptWork> {
  const current = await currentRevision(root, moduleId);
  if (!current) throw new NoSourceRevisionError();
  const read = async (revision: string) => {
    const [file, parts] = await Promise.all([readRevision(root, moduleId, revision), readCache(root, moduleId, revision, "parts")]);
    if (!file) throw new RevisionNotFoundError();
    if (!parts) throw new ModelNotReadyError();
    return { up: guessUp(file.program), parts };
  };
  const [old, now] = await Promise.all([read(current), read(id)]);
  const match = matchParts(old.parts, now.parts);
  return ({ placement, ...machine }, answers) => {
    const up = placement.up ?? old.up;
    // Another design program can stand for another way up. The machine still stands as it did.
    const stands = now.up === up ? placement : { ...placement, up };
    return keepWork({ match, before: old.parts, after: now.parts, up }, { ...machine, placement: stands }, answers);
  };
}
