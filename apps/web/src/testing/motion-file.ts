import { applyChanges, changeCycles, type CyclesChange, cycleOf, type MotionChange, type MotionFile, motionStamp, putCycle, type SavedMotion } from "@kinemate/schema";

/** What the page sends to change motion.json: changes of one cycle, or of the list of cycles with those of single ones (`cycles`). */
export type MotionBody = { on?: string; cycle?: string; accept?: string; changes: unknown[]; cycles?: { cycle: string; on: string; changes: MotionChange[] }[] };

/** motion.json `file` after the helper saved `body`, sent to `path`, as its routes do. It refuses a change made on an older copy. `accepts` makes the motion of a proposal. */
export function savedTo(file: SavedMotion, path: string, { on, cycle, accept, changes, cycles = [] }: MotionBody, accepts?: (was: MotionFile, id: string) => MotionFile): { file: SavedMotion; answer: SavedMotion } {
  const change = (now: SavedMotion, cycle: string | undefined, on: string | undefined, make: (was: MotionFile) => MotionFile) => {
    const was = cycleOf(now, cycle)!;
    if (on !== motionStamp(was)) throw new Error("The motion changed elsewhere.");
    return putCycle(now, cycle, make(was));
  };
  if (path.endsWith("/cycles")) {
    const listed = changes.length > 0 ? changeCycles(file, changes as CyclesChange[])! : file;
    const next = cycles.reduce<SavedMotion>((now, one) => change(now, one.cycle, one.on, (was) => applyChanges(was, one.changes)), listed);
    return { file: next, answer: next };
  }
  const next = change(file, cycle, on, (was) => (accept && accepts ? accepts(was, accept) : applyChanges(was, changes as MotionChange[])));
  return { file: next, answer: cycleOf(next, cycle)! };
}
