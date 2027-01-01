import { draftOf, guessUp, mainCycle, type PartsFile, type PartsMatch, placedBy, type Placement, type SaveResult, type UpdateAnswers } from "@kinemate/schema";
import { undo } from "@kinemate/schema/moves";
import { currentRevision, type HeldLock, type Machine, ModelNotReadyError, modulePaths, NoSourceRevisionError, readCache, readMachine, readNewestProposal, readRevision, RevisionNotFoundError, StillChangingError, switchMark, updateRevision } from "@kinemate/workspace";
import { type ChangedParts, changedParts, type KeptWork, keepWork, placed } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";

/** How often a preview or a comparison is worked out again when the module was switched meanwhile. */
const TRIES = 3;

const MATCH_CACHE = Symbol.for("kinemate.update.match");
const MATCH_MAX = 2;
const MATCH_IDLE_MS = 2 * 60_000;
type MatchEntry = { old: PartsFile; now: PartsFile; match: PartsMatch; timer: ReturnType<typeof setTimeout> };

const matchCache = (): Map<string, MatchEntry> => {
  const store = globalThis as { [MATCH_CACHE]?: Map<string, MatchEntry> };
  store[MATCH_CACHE] ??= new Map();
  return store[MATCH_CACHE];
};

function dropMatch(cache: Map<string, MatchEntry>, key: string) {
  const existing = cache.get(key);
  if (!existing) return;
  clearTimeout(existing.timer);
  cache.delete(key);
}

/** Reuses the `matchParts` result for the exact same frozen `PartsFile` pair across preview answers and the final update, freeing after 2 min idle. */
function cachedMatch(old: PartsFile, now: PartsFile): PartsMatch {
  const key = JSON.stringify([old.sha256, now.sha256, old.recipe]);
  const cache = matchCache();
  const hit = cache.get(key);
  if (hit && hit.old === old && hit.now === now) {
    clearTimeout(hit.timer);
    hit.timer = setTimeout(() => dropMatch(cache, key), MATCH_IDLE_MS);
    hit.timer.unref();
    cache.delete(key);
    cache.set(key, hit);
    return hit.match;
  }
  const match = matchParts(old, now);
  dropMatch(cache, key);
  while (cache.size >= MATCH_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    dropMatch(cache, oldest);
  }
  const timer = setTimeout(() => dropMatch(cache, key), MATCH_IDLE_MS);
  timer.unref();
  cache.set(key, { old, now, match, timer });
  return match;
}

/**
 * What the work of a module becomes on revision `id`, as `keepWork` says it: the questions, what else
 * changed, and the files. `draft` says whether a draft of Kinora's waits to be accepted, which the update ends:
 * only the accepted motion is carried over. Nothing is saved, so anyone can look. Fails with
 * `ModelNotReadyError` until both revisions are processed.
 */
export async function previewUpdate(root: string, moduleId: string, id: string, answers?: UpdateAnswers): Promise<KeptWork & { draft: boolean }> {
  return settled(root, moduleId, async () => {
    const [keep, machine, newest] = await Promise.all([keeper(root, moduleId, id), readMachine(modulePaths(root, moduleId)), readNewestProposal(root, moduleId)]);
    return () => ({ ...keep(machine, answers), draft: draftOf(mainCycle(machine.motion), newest) !== null });
  });
}

/**
 * What changed from revision `from` of a module to revision `to`, whichever is older and whatever the module is on, and how the
 * machine of `from` stands. Only to look at, so it asks nothing. Fails with `ModelNotReadyError` until both are processed.
 */
export async function compareRevisions(root: string, moduleId: string, from: string, to: string): Promise<ChangedParts & { placement: Placement }> {
  return settled(root, moduleId, async () => {
    const [on, old, now, { placement, look }] = await Promise.all([currentRevision(root, moduleId), readParts(root, moduleId, from), readParts(root, moduleId, to), readMachine(modulePaths(root, moduleId))]);
    return () => {
      const up = placement.up ?? (on === to ? now : old).up;
      const changed = changedParts({ match: cachedMatch(old.parts, now.parts), before: old.parts, after: now.parts, up }, look, on === from);
      // The module's placement was made on the file it is on. When that is `to`, the way back says how it stood in `from`.
      const stands = on === to ? placed(placement, up, { machineWent: undo(changed.went), up }) : placement;
      return { ...changed, placement: placedBy(stands, up) };
    };
  });
}

/** Reads something of a module, again when the module was switched meanwhile: the parts could be from before a restore and the work from after. What it gives does the sums once. */
async function settled<T>(root: string, moduleId: string, read: () => Promise<() => T>): Promise<T> {
  for (let tries = 0; tries < TRIES; tries++) {
    const on = await switchMark(root, moduleId);
    const work = await read();
    if ((await switchMark(root, moduleId)) === on) return work();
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

/** The parts of a revision, and the way up its design program draws. */
async function readParts(root: string, moduleId: string, revision: string) {
  const [file, parts] = await Promise.all([readRevision(root, moduleId, revision), readCache(root, moduleId, revision, "parts")]);
  if (!file) throw new RevisionNotFoundError();
  if (!parts) throw new ModelNotReadyError();
  return { up: guessUp(file.program), parts };
}

/** Matches the revision the module is on with revision `id`, reusing the cached match across preview answers and update. */
async function keeper(root: string, moduleId: string, id: string): Promise<(machine: Machine, answers?: UpdateAnswers) => KeptWork> {
  const current = await currentRevision(root, moduleId);
  if (!current) throw new NoSourceRevisionError();
  const [old, now] = await Promise.all([readParts(root, moduleId, current), readParts(root, moduleId, id)]);
  const match = cachedMatch(old.parts, now.parts);
  return ({ placement, ...machine }, answers) => {
    const up = placement.up ?? old.up;
    // Another design program can stand for another way up. The machine still stands as it did.
    const stands = now.up === up ? placement : { ...placement, up };
    return keepWork({ match, before: old.parts, after: now.parts, up }, { ...machine, placement: stands }, answers);
  };
}
