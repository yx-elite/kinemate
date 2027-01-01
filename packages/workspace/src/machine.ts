import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { asCurrentFile, type Current, CurrentFile, LookFile, OldLookFile, PlacementFile, SavedMotion } from "@kinemate/schema";
import { ModuleSwitchedError, StillChangingError } from "./errors.ts";
import { readJson, readUnlessBroken } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { type HeldLock, removeAsBuilder, writeAsBuilder } from "./lock/lock.ts";
import { type machineFiles, type ModulePaths, modulePaths } from "./paths.ts";

/** The files that say how a module moves, looks and stands: the module's own, or a version's copies, which have no `current`. */
export type MachineFiles = ReturnType<typeof machineFiles> & Partial<Pick<ModulePaths, "current">>;

/** How a module moves, looks and stands. `motion` is the whole motion.json, with every cycle, or null before a proposal was accepted. */
export type Machine = { motion: SavedMotion | null; look: LookFile; placement: PlacementFile };

/** What nobody has chosen yet: no look.json, or no placement.json. */
const NOTHING_CHOSEN = { format: 1 } as const;

/** current.json, or undefined for none. A damaged one counts as none too: the module is then on its newest STEP file. */
export const readCurrent = ({ current }: Pick<ModulePaths, "current">): Promise<CurrentFile | undefined> => readUnlessBroken(current, CurrentFile, undefined);

const currentOf = async ({ current }: MachineFiles) => (current === undefined ? undefined : readCurrent({ current }));

/** Reads each part of a machine from its own file. */
const OWN: { [K in keyof Machine]: (files: MachineFiles) => Promise<Machine[K]> } = {
  motion: async (files) => (await readJson(files.motion, SavedMotion)) ?? null,
  look: async (files) => (await readJson(files.look, LookFile)) ?? NOTHING_CHOSEN,
  placement: async (files) => {
    const file = await readJson(files.placement, PlacementFile);
    if (file) return file;
    const old = await readJson(files.look, OldLookFile);
    return old?.up ? { format: 1, up: old.up } : NOTHING_CHOSEN;
  },
};

/** Reads one part of a machine: from a switch that isn't in the module's own files yet (see `switchTo`), else from its own file. */
const partOf = <K extends keyof Machine>(part: K) => async (files: MachineFiles): Promise<Machine[K]> => {
  const machine = (await currentOf(files))?.machine;
  return machine ? machine[part] : OWN[part](files);
};

/** The whole motion in `files`, with every cycle, or null before a proposal was accepted. */
export const motionIn = partOf("motion");

/** The look in `files`, or nothing chosen when there is no look.json. */
export const lookIn = partOf("look");

/**
 * The placement in `files`, or nothing chosen. A module from before placement.json may have its up
 * axis in look.json: that counts until the builder saves a placement.
 */
export const placementIn = partOf("placement");

/** How often a machine is read again when a switch came in between. */
const TRIES = 5;

/**
 * How the machine in `files` moves, looks and stands, all of it from before a switch or all from after:
 * current.json is the same before and after the three files are read, or it holds all three. Fails
 * with `StillChangingError` when the module is switched again and again.
 */
export async function readMachine(files: MachineFiles): Promise<Machine> {
  for (let tries = 0; tries < TRIES; tries++) {
    const current = await currentOf(files);
    if (current?.machine) return current.machine;
    const [motion, look, placement] = await Promise.all([OWN.motion(files), OWN.look(files), OWN.placement(files)]);
    if (isDeepStrictEqual(await currentOf(files), current)) return { motion, look, placement };
  }
  throw new StillChangingError();
}

/** Writes `machine` into a version's folder that is still being made, so nobody else reads it yet. */
export async function writeMachineCopy(files: MachineFiles, { motion, look, placement }: Machine): Promise<void> {
  const options = { makeFolder: false };
  await Promise.all([
    motion ? writeJsonSafely(files.motion, SavedMotion, motion, options) : undefined,
    writeJsonSafely(files.look, LookFile, look, options),
    writeJsonSafely(files.placement, PlacementFile, placement, options),
  ]);
}

/** A new mark for a restore or an update (see `CurrentFile`). */
export const newMark = (): string => randomUUID();

/**
 * Puts the module on another STEP file and its motion, look and placement in one step, for its builder:
 * the one write of current.json, which holds them all. Until it, nothing changed, and from then on
 * everyone reads the new ones. Then each goes into its own file (`settle`). Fails with `LockLostError`
 * when someone took over before that write.
 */
export async function switchTo(held: HeldLock, current: Current): Promise<void> {
  await writeAsBuilder(held, modulePaths(held.root, held.moduleId).current, CurrentFile, asCurrentFile(current));
  // The switch is done. What stops this one, such as a full disk or a takeover, is left to the next write.
  await settle(held).catch(() => undefined);
}

/**
 * Finishes a switch that a crash or a full disk stopped halfway: puts what current.json still holds into
 * the module's own files, a motion it lacks away. Every write of the module's motion, look, placement or
 * current.json comes after it, or a switch finished later would undo that write. It can run again and again.
 */
export async function settle(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  // A disk that can't say whether there is a switch fails here: then nothing may be written.
  const current = await readCurrent(paths);
  if (!current?.machine) return;
  const { machine, ...settled } = current;
  if (machine.motion) await writeAsBuilder(held, paths.motion, SavedMotion, machine.motion);
  else await removeAsBuilder(held, paths.motion, SavedMotion);
  await writeAsBuilder(held, paths.look, LookFile, machine.look);
  await writeAsBuilder(held, paths.placement, PlacementFile, machine.placement);
  await writeAsBuilder(held, paths.current, CurrentFile, asCurrentFile(settled));
}

/** The mark of the module's last restore or update, or "" before the first one. What a page saves goes with the mark it was shown with (see `settleFor`). */
export const switchMark = async (root: string, moduleId: string): Promise<string> => (await readCurrent(modulePaths(root, moduleId)))?.mark ?? "";

/**
 * As `settle`, before a save made on a page that showed the module with the switch `madeOn`. Fails with
 * `ModuleSwitchedError` when another came since: the save may name parts of the other STEP file. Without
 * `madeOn`, what is saved was made on the module as it is.
 */
export async function settleFor(held: HeldLock, madeOn: string | undefined): Promise<void> {
  if (madeOn !== undefined && madeOn !== (await switchMark(held.root, held.moduleId))) throw new ModuleSwitchedError();
  await settle(held);
}
