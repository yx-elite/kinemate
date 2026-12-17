import { LookFile, MotionFile, OldLookFile, PlacementFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { type HeldLock, removeAsBuilder, writeAsBuilder } from "./lock/lock.ts";
import type { machineFiles } from "./paths.ts";

/** The files that say how a module moves, looks and stands: the module's own, or a version's copies. */
export type MachineFiles = ReturnType<typeof machineFiles>;

/** How a module moves, looks and stands. `motion` is null before a proposal was accepted. */
export type Machine = { motion: MotionFile | null; look: LookFile; placement: PlacementFile };

/** What nobody has chosen yet: no look.json, or no placement.json. */
const NOTHING_CHOSEN = { format: 1 } as const;

/** The motion in `files`, or null before a proposal was accepted. */
export async function motionIn(files: MachineFiles): Promise<MotionFile | null> {
  return (await readJson(files.motion, MotionFile)) ?? null;
}

/** The look in `files`, or nothing chosen when there is no look.json. */
export async function lookIn(files: MachineFiles): Promise<LookFile> {
  return (await readJson(files.look, LookFile)) ?? NOTHING_CHOSEN;
}

/**
 * The placement in `files`, or nothing chosen. A module from before placement.json may have its up
 * axis in look.json: that counts until the builder saves a placement.
 */
export async function placementIn(files: MachineFiles): Promise<PlacementFile> {
  const file = await readJson(files.placement, PlacementFile);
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
 * Makes the module's own `files` say `machine`, for its builder: a motion it lacks is removed. Fails
 * with `LockLostError` when someone took over. Each file is replaced whole, one after another.
 */
export async function writeMachine(held: HeldLock, files: MachineFiles, { motion, look, placement }: Machine): Promise<void> {
  if (motion) await writeAsBuilder(held, files.motion, MotionFile, motion);
  else await removeAsBuilder(held, files.motion);
  await writeAsBuilder(held, files.look, LookFile, look);
  await writeAsBuilder(held, files.placement, PlacementFile, placement);
}
