// Tells each part of the page where the scroll is, once for every picture the browser draws. Nothing takes the scroll over: the page only follows it.
// First every part reads, then every part writes: a part that reads after another one wrote would make the browser lay out the page again, in the middle
// of a picture.
import { frame } from "../dom.ts";
import { clamp } from "../math.ts";
import { canPin, narrow } from "../window.ts";
import { onLand } from "./glide.ts";

/** Where a part is, in window heights: how far it came in (0 to 1), how far the scroll is through it, and how far it went out (0 to 1). */
export type Where = { come: number; at: number; go: number; /** The height of the window, and its own, in pixels. */ high: number; tall: number };
/** Reads what it needs, and gives back how to write it. */
type Part = () => (() => void) | void;
type Follower = { el: HTMLElement; high: () => number; draw: (where: Where) => void; key: string };
const followers: Follower[] = [],
  parts: Part[] = [];
let asked = false;

function draw() {
  asked = false;
  for (const write of [...parts, ...followers.map(readerOf)].map((read) => read())) write?.();
}
const readerOf =
  (one: Follower): Part =>
  () => {
    const { top, bottom, height } = one.el.getBoundingClientRect(),
      high = one.high(),
      // Far out of sight nothing changes any more, so nothing is drawn.
      key = `${Math.round(clamp(top, -height - 1, high + 1) * 4)} ${high} ${height}`;
    if (key === one.key || !high) return;
    one.key = key;
    return () => one.draw({ come: clamp(1 - top / high), at: clamp(-top / high, 0, height / high - 1), go: clamp(1 - bottom / high), high, tall: height });
  };
function soon() {
  if (asked) return;
  asked = true;
  requestAnimationFrame(draw);
}
function afresh() {
  for (const one of followers) one.key = "";
  soon();
}

/** The page stands for so long once it no longer moves, in ms. */
const STANDS = 200;
let movedAt = -Infinity;
/** The page moves, or did a moment ago. What is heavy and can wait, waits. */
export const scrolls = () => performance.now() - movedAt < STANDS;
/** Done once the page stands. */
export async function stands() {
  while (scrolls()) await frame();
}
const restful: (() => void)[] = [];
/** Calls `go` each time the page stands again, for what reaches many elements at once, such as `inert`. While the page moves a browser has no time for it. */
export const onStand = (go: () => void) => void restful.push(go);
let moves = false;
async function rests() {
  if (moves) return;
  moves = true;
  await stands();
  moves = false;
  for (const go of restful) go();
}

/** Runs `part` in each picture the page scrolled for. Gives back how to run it at once. */
export function onScroll(part: Part) {
  parts.push(part);
  return () => part()?.();
}
/** Calls `go` for `el` each time the scroll moved it in sight. */
export function follow(el: HTMLElement, high: () => number, go: (where: Where) => void) {
  followers.push({ el, high, draw: go, key: "" });
  soon();
}

const showPins = () => document.documentElement.toggleAttribute("data-pins", canPin());
/** Calls `go` once the window has room for pinned sections: at once, or when somebody makes it wider. */
export function onRoom(go: () => void) {
  if (canPin()) return go();
  narrow.addEventListener("change", function first() {
    if (!canPin()) return;
    narrow.removeEventListener("change", first);
    go();
  });
}
/** Starts all this. Every page calls it once, before its parts. */
export function startScroll() {
  showPins();
  narrow.addEventListener("change", () => {
    showPins();
    afresh();
  });
  const moved = () => {
    movedAt = performance.now();
    void rests();
    soon();
  };
  addEventListener("scroll", moved, { passive: true });
  addEventListener("resize", afresh);
  onLand(afresh);
}
