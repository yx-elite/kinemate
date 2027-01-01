import { type ChangeCounts, type ChangeLine, EMPTY_MOTION, type LookFile, mainCycle, type Materials, type PartChanges, placedBy, type PlacementFile, type Side, SIDES, type Up, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { dot, type Move, movedPoint, type Point, turned } from "@kinemate/schema/moves";
import type { Machine } from "@kinemate/workspace";
import { changeCounts, changeLines, partChanges } from "./change-lines.ts";
import { keepLook } from "./keep-look.ts";
import { type KeptMotion, keepMotion, type Revisions, UPWARD } from "./keep-motion.ts";

/** What changed from one revision to another, where the whole machine went in its file, and the materials of both. */
export type ChangedParts = { changes: ChangeLine[]; counts: ChangeCounts; parts: PartChanges; went: Move; materials: { from: Materials; to: Materials } };
/** A person's work on a newer revision: the files, the questions with their suggested answers, and what else changed. */
export type KeptWork = ChangedParts & { machine: Machine; questions: UpdateQuestion[] };

/**
 * Carries the work on a machine onto a newer revision of it: its motion, look, saved views, tours and
 * placement. `answers` are the person's, by the id of the question. A question without one gets its
 * suggested answer, and stays in the motion's `toCheck`. It reads no file and writes none, so a screen
 * can ask it again after each answer. See "Keeping your work" in docs/geometry.md.
 */
export function keepWork(revisions: Revisions, { motion, look, placement }: Machine, answers: UpdateAnswers = {}): KeptWork {
  const kept = keepMotion(revisions, motion ?? EMPTY_MOTION, answers);
  const lookNow = keepLook(revisions, kept, look, mainCycle(motion)?.steps ?? []);
  return {
    machine: { motion: motion && kept.motion, look: lookNow, placement: placed(placement, revisions.up, kept) },
    questions: kept.questions,
    ...changed(kept, look, lookNow),
  };
}

const changed = (kept: KeptMotion, { materials: from = {} }: LookFile, { materials: to = {} }: LookFile): ChangedParts => ({ changes: changeLines(kept), counts: changeCounts(kept), parts: partChanges(kept), went: kept.machineWent, materials: { from, to } });

/** What changed, with no work to carry over: with nothing to ask about, every change is in the list. `look` is the module's, made on the older file when `carries` says so. */
export function changedParts(revisions: Revisions, look: LookFile, carries: boolean): ChangedParts {
  const kept = keepMotion(revisions, EMPTY_MOTION, {});
  return changed(kept, look, carries ? keepLook(revisions, kept, look, []) : look);
}

/** The floor goes with the whole machine, and when the machine turned in its file, so do its front and what is up. */
export function placed(placement: PlacementFile, was: Up, { machineWent, up }: Pick<KeptMotion, "machineWent" | "up">): PlacementFile {
  const { floor, ...rest } = placement;
  const above = ([x, y, z]: Point): Point => [x * (floor ?? 0), y * (floor ?? 0), z * (floor ?? 0)];
  const stands: PlacementFile = { ...rest, ...(floor !== undefined && { floor: dot(movedPoint(machineWent, above(UPWARD[was])), UPWARD[up]) }) };
  const front = sideAfter(machineWent, placedBy(placement, was).front);
  if (front && !SIDES[up].includes(front)) return stands;
  // Between two sides there is no front to name, but what is up is known.
  if (!front) return up === was ? stands : { format: 1, up, ...(stands.floor !== undefined && { floor: stands.floor }) };
  return front === placedBy(placement, was).front && up === was ? stands : { ...stands, up, front };
}

/** The side of the drawing `side` is after `move`, or undefined when that is between two. */
const sideAfter = (move: Move, side: Side): Side | undefined => {
  const way = turned(move, wayOf(side));
  return (["+x", "-x", "+y", "-y", "+z", "-z"] as const).find((other) => dot(way, wayOf(other)) > 0.999);
};
const wayOf = ([sign, axis]: Side | string): Point => ["x", "y", "z"].map((each) => (each === axis ? (sign === "-" ? -1 : 1) : 0)) as unknown as Point;
