import { type ChangeCounts, type ChangeLine, EMPTY_MOTION, type PlacementFile, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import type { Machine } from "@kinemate/workspace";
import { changeCounts, changeLines } from "./change-lines.ts";
import { keepLook } from "./keep-look.ts";
import { keepMotion, type Revisions } from "./keep-motion.ts";

/** A person's work on a newer revision: the files, the questions with their suggested answers, and what else changed. */
export type KeptWork = { machine: Machine; questions: UpdateQuestion[]; changes: ChangeLine[]; counts: ChangeCounts };

/**
 * Carries the work on a machine onto a newer revision of it: its motion, look, saved views, tours and
 * placement. `answers` are the person's, by the id of the question. A question without one gets its
 * suggested answer, and stays in the motion's `toCheck`. It reads no file and writes none, so a screen
 * can ask it again after each answer. See "Keeping your work" in docs/geometry.md.
 */
export function keepWork(revisions: Revisions, { motion, look, placement }: Machine, answers: UpdateAnswers = {}): KeptWork {
  const { match, up } = revisions;
  const kept = keepMotion(revisions, motion ?? EMPTY_MOTION, answers);
  const height = match.shift[up === "z" ? 2 : 1];
  return {
    machine: { motion: motion && kept.motion, look: keepLook(revisions, kept, look, motion?.steps ?? []), placement: placed(placement, height) },
    questions: kept.questions,
    changes: changeLines(kept),
    counts: changeCounts(kept),
  };
}

/** The floor goes with the whole machine. */
const placed = ({ floor, ...rest }: PlacementFile, by: number): PlacementFile => ({ ...rest, ...(floor !== undefined && { floor: floor + by }) });
