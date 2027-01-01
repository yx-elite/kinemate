// The bar of the step, by hand: a drag at its end, or the arrow keys.
import { onDrag } from "../../shared/drag.ts";
import { clamp } from "../../shared/math.ts";
import { RULER, STEP } from "./cycle.ts";

type Hand = {
  /** Whether it can be changed now, and how long it is. */
  can: () => boolean;
  now: () => number;
  takes: () => void;
  /** Another length. */
  sets: (step: number) => void;
  /** The hand lets go of the bar. */
  leaves: () => void;
};
export function ownLength(bar: HTMLElement, ruler: HTMLElement, { can, now, takes, sets, leaves }: Hand) {
  const bounded = (step: number) => clamp(step, STEP.least, STEP.most),
    /** To a tenth of a second. */
    tenth = (step: number) => bounded(Math.round(step * 10) / 10);
  let holds = false,
    wish = 0;
  onDrag(bar, {
    at: can,
    start() {
      holds = true;
      wish = now();
      takes();
    },
    move(_, x) {
      wish += (x / ruler.clientWidth) * RULER;
      sets(bounded(wish));
    },
    done() {
      holds = false;
      sets(tenth(wish));
      leaves();
    },
  });
  bar.addEventListener("keydown", (event) => {
    const by = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 }[event.key];
    if (!by || !can()) return;
    event.preventDefault();
    takes();
    sets(tenth(now() + by));
  });
  return () => holds;
}
