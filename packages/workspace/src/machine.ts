import { CurrentFile, LookFile, MotionFile, OldLookFile, PlacementFile } from "@kinemate/schema";
import { InvalidFileError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { type HeldLock, removeAsBuilder, writeAsBuilder } from "./lock/lock.ts";
import { type machineFiles, type ModulePaths, modulePaths } from "./paths.ts";

/** The files that say how a module moves, looks and stands: the module's own, or a version's copies, which have no `current`. */
export type MachineFiles = ReturnType<typeof machineFiles> & Partial<Pick<ModulePaths, "current">>;

/** How a module moves, looks and stands. `motion` is null before a proposal was accepted. */
export type Machine = { motion: MotionFile | null; look: LookFile; placement: PlacementFile };

/** What nobody has chosen yet: no look.json, or no placement.json. */
const NOTHING_CHOSEN = { format: 1 } as const;

/** current.json, or undefined for none. One that can't be read counts as none: the module is then on its newest STEP file. */
export const readCurrent = ({ current }: Pick<ModulePaths, "current">): Promise<CurrentFile | undefined> => readJson(current, CurrentFile).catch(() => undefined);

/** The machine of a switch that isn't in the module's own files yet (see `switchTo`): then it counts, and not those files. */
const switched = async ({ current }: MachineFiles): Promise<Machine | undefined> => (current === undefined ? undefined : (await readCurrent({ current }))?.machine);

/** The motion in `files`, or null before a proposal was accepted. */
export async function motionIn(files: MachineFiles): Promise<MotionFile | null> {
  const machine = await switched(files);
  if (machine) return machine.motion;
  return (await readJson(files.motion, MotionFile)) ?? null;
}

/** The look in `files`, or nothing chosen when there is no look.json. */
export async function lookIn(files: MachineFiles): Promise<LookFile> {
  return (await switched(files))?.look ?? (await readJson(files.look, LookFile)) ?? NOTHING_CHOSEN;
}

/**
 * The placement in `files`, or nothing chosen. A module from before placement.json may have its up
 * axis in look.json: that counts until the builder saves a placement.
 */
export async function placementIn(files: MachineFiles): Promise<PlacementFile> {
  const file = (await switched(files))?.placement ?? (await readJson(files.placement, PlacementFile));
  if (file) return file;
  const old = await readJson(files.look, OldLookFile);
  return old?.up ? { format: 1, up: old.up } : NOTHING_CHOSEN;
}

/** How the machine in `files` moves, looks and stands. */
export async function readMachine(files: MachineFiles): Promise<Machine> {
  const [motion, look, placement] = await Promise.all([motionIn(files), lookIn(files), placementIn(files)]);
  return { motion, look, placement };
}

/** Writes `machine` into a version's folder that is still being made, so nobody else reads it yet. */
export async function writeMachineCopy(files: MachineFiles, { motion, look, placement }: Machine): Promise<void> {
  const options = { makeFolder: false };
  await Promise.all([
    motion ? writeJsonSafely(files.motion, MotionFile, motion, options) : undefined,
    writeJsonSafely(files.look, LookFile, look, options),
    writeJsonSafely(files.placement, PlacementFile, placement, options),
  ]);
}

/**
 * Puts the module on another STEP file and its motion, look and placement in one step, for its builder:
 * the one write of current.json, which holds them all. Until it, nothing changed, and from then on
 * everyone reads the new ones. Then each goes into its own file (`settle`). Fails with `LockLostError`
 * when someone took over before that write.
 */
export async function switchTo(held: HeldLock, current: Omit<CurrentFile, "format">): Promise<void> {
  await writeAsBuilder(held, modulePaths(held.root, held.moduleId).current, CurrentFile, { format: 1, ...current });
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
  // A damaged current.json holds no switch. A disk that can't say is not the same: then nothing may be written.
  const current = await readJson(paths.current, CurrentFile).catch((error: unknown) => {
    if (error instanceof InvalidFileError) return undefined;
    throw error;
  });
  if (!current?.machine) return;
  const { machine, ...settled } = current;
  if (machine.motion) await writeAsBuilder(held, paths.motion, MotionFile, machine.motion);
  else await removeAsBuilder(held, paths.motion);
  await writeAsBuilder(held, paths.look, LookFile, machine.look);
  await writeAsBuilder(held, paths.placement, PlacementFile, machine.placement);
  await writeAsBuilder(held, paths.current, CurrentFile, settled);
}
