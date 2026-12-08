import os from "node:os";

const GB = 1024 ** 3;

/**
 * The memory rule: how much a whole-file read is expected to need at its peak, from the STEP
 * file's size. Measured on dense Inventor files on an Apple M4 (see docs/geometry.md).
 */
export const NEEDS_PER_STEP_BYTE = 8;
export const NEEDS_BASE = 1 * GB;
/** The share of this computer's memory processing may use. The rest is for the system, the browser and the helper. */
export const MAY_USE = 0.8;

/**
 * Whole file, or piece by piece when the whole file won't fit. `needs` and `has` are bytes of
 * memory. `most` is the biggest STEP file, in bytes, that fits whole: the most each piece may hold.
 */
export type ProcessingPlan = { mode: "whole" | "pieces"; needs: number; has: number; most: number };

/**
 * Says whether a STEP file of `stepBytes` fits in a computer with `totalMemory` bytes. It uses
 * total memory, not free memory, which changes every second.
 */
export function planProcessing(stepBytes: number, totalMemory: number = computerMemory()): ProcessingPlan {
  const needs = NEEDS_PER_STEP_BYTE * stepBytes + NEEDS_BASE;
  const most = Math.floor((MAY_USE * totalMemory - NEEDS_BASE) / NEEDS_PER_STEP_BYTE);
  return { mode: needs <= MAY_USE * totalMemory ? "whole" : "pieces", needs, has: totalMemory, most };
}

/** This computer's memory, in bytes. Tests set KINEMATE_MEMORY_GB to pretend the computer is small. */
function computerMemory(): number {
  const pretend = Number(process.env.KINEMATE_MEMORY_GB);
  return pretend > 0 ? pretend * GB : os.totalmem();
}
