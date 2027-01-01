// Things that stand in the room move a little with the mouse, each by its own way, so near ones and far ones come apart. Not on a touch screen, not on a weak
// computer and not for somebody who asked for less motion.
import { power } from "./power.ts";
import { softly } from "./softly.ts";
import { canPin, mouse } from "./window.ts";

/** How late the things are, in ms. */
const LATE = 143;

type Thing = { els: HTMLElement[]; x: number; y: number; much: number; seen: boolean };
const things = new Map<Element, Thing>();
let at = [0, 0];
const lay = ({ els, x, y, much }: Thing) => {
  for (const el of els) el.style.translate = `${(at[0] * x * much).toFixed(2)}px ${(at[1] * y * much).toFixed(2)}px`;
};
const to = softly(
  [0, 0],
  (x, y) => {
    at = [x, y];
    for (const one of things.values()) if (one.seen) lay(one);
  },
  LATE,
);
/** Whether anything here moves with the mouse. */
export const leansToMouse = () => mouse.matches && canPin() && power() === "strong";

/** What is out of sight stays as it is until it comes back. */
let watch: IntersectionObserver | undefined;
function start() {
  watch = new IntersectionObserver((all) => {
    for (const { target, isIntersecting } of all) {
      const one = things.get(target)!;
      one.seen = isIntersecting;
      lay(one);
    }
  });
  addEventListener(
    "pointermove",
    ({ pointerType, clientX, clientY }) => {
      if (pointerType === "mouse") to(leansToMouse() ? [(clientX / innerWidth) * 2 - 1, (clientY / innerHeight) * 2 - 1] : [0, 0]);
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => to([0, 0]));
}

/** `el` moves with the mouse, by `x` and `y` pixels when that is at the window's edge. */
export function drifts(el: HTMLElement, x: number, y: number) {
  const one: Thing = { els: [el], x, y, much: 1, seen: false };
  things.set(el, one);
  if (mouse.matches) {
    lay(one);
    if (!watch) start();
    watch!.observe(el);
  }
  return {
    /** Another picture of the same thing goes with it. */
    with(other: HTMLElement) {
      one.els.push(other);
      lay(one);
    },
    /** How much of its way it goes, from 0 to 1. */
    by(much: number) {
      if (much === one.much) return;
      one.much = much;
      if (one.seen) lay(one);
    },
  };
}
