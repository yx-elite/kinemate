import { cubicBezier } from "motion/react";
import { EASE_FLUID, lessMotion } from "@/lib/glide";
import { fly } from "./fly";

/** How long your words take from the box to the line, and from the line to their place in the chat. */
const FLY_MS = 420;
const ease = cubicBezier(...EASE_FLUID);

/** Where the words of each message on its way stood last, its first letter on the page, and whether that was in the line. One object, changed in place. */
const left = new Map<string, { x: number; y: number; inLine: boolean }>();

/** Where its words are, in the line (`data-waiting`) or in the chat (`data-message`), and what of it flies. */
const wordsOf = (element: Element) => element.querySelector<HTMLElement>("[data-words]");
const boxOf = () => document.querySelector<HTMLTextAreaElement>("[data-ask]");

/** Notes that message `id` leaves the box you write in, just before it does. */
export function leavesBox(id: string) {
  const box = boxOf()?.getBoundingClientRect();
  if (box && box.width > 0) left.set(id, { x: box.left, y: box.top, inLine: false });
}

/** Notes where messages stand in the line, just before Kinora's news takes them out of it. */
export function leavesLine(ids: readonly string[]) {
  for (const id of ids) {
    const row = document.querySelector(`[data-waiting="${id}"]`);
    const words = row && wordsOf(row)?.getBoundingClientRect();
    if (words && words.width > 0) left.set(id, { x: words.left, y: words.top, inLine: true });
  }
}

/** Whether an element shows in the box it scrolls in, once that has scrolled to its newest words. */
function inSight(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  const scrolls = element.closest("[data-scrolls]")?.getBoundingClientRect();
  return box.width > 0 && (!scrolls || (box.bottom > scrolls.top && box.top < scrolls.bottom));
}

/**
 * Flies the words that just left to where they stand now: from the box to their row in the line, and from there to the chat,
 * where they become your bubble. Call it once the page has drawn them, before it shows. What counts is where they end: with less motion asked for, or out of sight,
 * they just stand there.
 */
export function land() {
  for (const [id, from] of left) {
    const bubble = document.querySelector<HTMLElement>(`[data-message="${id}"]`);
    const row = document.querySelector(`[data-waiting="${id}"]`);
    // One that left the line and has no place in the chat was taken out: it fades where it is.
    const to = bubble ?? (row && !from.inLine ? wordsOf(row) : null);
    if (!to || lessMotion()) continue;
    // A line that goes as a whole still shows its last words for a moment: here they fly already.
    if (bubble && row instanceof HTMLElement) row.style.visibility = "hidden";
    if (!bubble) hintLast();
    to.style.opacity = "0";
    // The chat scrolls down to a new message after this, and before the next picture.
    requestAnimationFrame(() => {
      const show = () => (to.style.opacity = "");
      if (!inSight(to)) return show();
      const box = to.getBoundingClientRect();
      const words = (wordsOf(to) ?? to).getBoundingClientRect();
      const start = { x: from.x - (words.left - box.left) + box.width / 2, y: from.y - (words.top - box.top) + box.height / 2 };
      void fly(to, to, { from: start, ms: FLY_MS, ease, glides: bubble ? null : row?.closest("section") }).then(show);
    });
  }
  left.clear();
}

/** The grey words of the empty box come back once yours are out of it. */
function hintLast() {
  const box = boxOf();
  if (!box) return;
  box.dataset.hintLast = "";
  setTimeout(() => delete box.dataset.hintLast, FLY_MS);
}
