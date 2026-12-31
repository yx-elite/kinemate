import { isDeepStrictEqual } from "node:util";
import { guessUp, isFastener, ModuleFile, type Placement, placedBy } from "@kinemate/schema";
import { type ModelFileName, openModelFile, readCache, readRevision } from "./cache.ts";
import { ModelNotReadyError, ModuleNotFoundError, NoSourceRevisionError, RevisionNotFoundError, StillChangingError } from "./errors.ts";
import { fastenerList } from "./fasteners.ts";
import { readJson } from "./fs/read-json.ts";
import { type Machine, readMachine } from "./machine.ts";
import { assertKnown } from "./newer.ts";
import { modulePaths } from "./paths.ts";
import { currentRevision } from "./revisions.ts";
import { listVersions, readVersion, versionLike } from "./versions.ts";

/** One machine, every part of it from the same moment. */
export type OpenedMachine = {
  /** The module's name, as it was typed. */
  name: string;
  /** The version that keeps it: the one asked for, or for the module as it is now the one it is just like, if any. */
  version?: string;
  revision: string;
  machine: Machine;
  placement: Placement;
  /** The paths of its fasteners, which the 3D view hides at first. */
  fasteners: string[];
  /** Its 3D model file. */
  model: Uint8Array;
};

/** How often a machine that changes while it is read is read again. */
const TRIES = 3;

/**
 * Opens a module as it is now (`version` null) or as a saved version kept it, to share it: its
 * motion, look and placement, and the 3D model of the STEP file they belong to. A version never
 * borrows what the module has today: one from before Kinemate kept the motion has none.
 *
 * The builder may change the module meanwhile, one file at a time. So a machine as it is now is read
 * twice, and again until both reads agree. Fails with `ModelNotReadyError` until processing made the
 * model, with `StillChangingError`, and with `NewerModuleError`: what goes out must be the whole machine. `file` is the full model, or the simpler one.
 */
export async function openMachine(root: string, moduleId: string, version: string | null, file: ModelFileName): Promise<OpenedMachine> {
  const module = await readJson(modulePaths(root, moduleId).file, ModuleFile);
  if (!module) throw new ModuleNotFoundError();
  await assertKnown(root, moduleId);
  for (let left = TRIES; left > 0; left--) {
    const { revision, machine } = await machineAt(root, moduleId, version);
    const opened = await openModelFile(root, moduleId, revision, file);
    if (!opened) throw new ModelNotReadyError();
    // Read whole at once, which closes the file, whatever happens after.
    const [model, source, parts, again] = await Promise.all([new Response(opened.stream).bytes(), readRevision(root, moduleId, revision), readCache(root, moduleId, revision, "parts"), machineAt(root, moduleId, version)]);
    if (!source) throw new RevisionNotFoundError();
    if (!parts) throw new ModelNotReadyError();
    // Without its time, the model was made again between two reads: see `openModelFile`.
    if (opened.madeAt === null || !isDeepStrictEqual(again, { revision, machine })) continue;
    const kept = version ?? (await versionLike(modulePaths(root, moduleId), await listVersions(root, moduleId), revision, machine))?.id;
    return {
      name: module.name,
      ...(kept !== undefined && { version: kept }),
      revision,
      machine,
      placement: placedBy(machine.placement, guessUp(source.program)),
      fasteners: fastenerList(parts, machine.look.fasteners).parts.filter(isFastener).flatMap((part) => part.paths),
      model,
    };
  }
  throw new StillChangingError();
}

/** The STEP file the module is on, or was on at `version`, and how the machine moved, looked and stood. */
async function machineAt(root: string, moduleId: string, version: string | null): Promise<{ revision: string; machine: Machine }> {
  if (version !== null) {
    const saved = await readVersion(root, moduleId, version);
    return { revision: saved.version.revision, machine: saved.machine };
  }
  const revision = await currentRevision(root, moduleId);
  if (!revision) throw new NoSourceRevisionError();
  return { revision, machine: await readMachine(modulePaths(root, moduleId)) };
}
