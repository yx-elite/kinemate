// Takes the page to a place in one soft curve, up or down. A wheel, a touch, a key or a press stops it at once. A pinned scene is many windows of
// scroll but stands still while they pass, so its scroll passes in a moment: the eye sees one even way. Nothing starts on the way: clips and downloads
// wait until the page lands. With less motion the page is simply there.
import { clamp } from "../math.ts";
import { stopOthers } from "../one-at-a-time.ts";
import { calm } from "../window.ts";

let on = false,
  once: (() => void)[] = [],
  stop: () => void = () => undefined;
const always: (() => void)[] = [];
export const gliding = () => on;
/** Calls `go` now, or once the page stands again. */
export function landed(go: () => void) {
  if (on) once.push(go);
  else go();
}
/** Calls `go` each time the page landed. */
export const onLand = (go: () => void) => {
  always.push(go);
};
export const stopGlide = () => stop();

/** A part of the page whose picture stands while it scrolls, in pixels of scroll. */
type Still = {
  el: HTMLElement;
  /** How long it stands. */
  long: () => number;
  /** Where a link to it lands, from its top. */
  first: () => number;
  /** How much of the way each window of it counts. */
  counts: number;
};
const stills: Still[] = [];
export const standsStill = (one: Still) => {
  stills.push(one);
};

const topOf = (el: Element) => el.getBoundingClientRect().top + scrollY;
/** Where the page stands for a link: a scene at its first step, a section whole and clear of the top bar. Null when there is no such place. */
export function placeOf(id: string) {
  if (id === "main" || id === "top") return 0;
  const el = document.getElementById(id);
  if (!el) return null;
  const still = stills.find((one) => one.el === el);
  let at = topOf(el);
  if (still && still.long() > 0) at += still.first();
  // The last section stands at the top of the window, every other one in its middle.
  else if (!el.matches("main > section:last-of-type")) at -= Math.max(0, (innerHeight - el.offsetHeight) / 2);
  return Math.round(clamp(at, 0, document.documentElement.scrollHeight - innerHeight));
}

/** cubic-bezier(.45, 0, .12, 1) */
function soft(t: number) {
  let a = 0,
    b = 1;
  for (let i = 0; i < 22; i++) {
    const u = (a + b) / 2,
      x = 3 * (1 - u) ** 2 * u * 0.45 + 3 * (1 - u) * u * u * 0.12 + u ** 3;
    if (x < t) a = u;
    else b = u;
  }
  return 3 * (1 - a) * a * a + a ** 3;
}

/** The way from `from` to `to` in pieces, each with the length it counts for. */
function piecesOf(from: number, to: number) {
  const [low, high] = [Math.min(from, to), Math.max(from, to)],
    ranges = stills.map((one) => ({ start: topOf(one.el), end: topOf(one.el) + one.long(), counts: one.counts })),
    cuts = [low, high, ...ranges.flatMap(({ start, end }) => [start, end]).filter((y) => y > low && y < high)].sort((x, y) => x - y);
  const pieces = cuts.slice(1).map((end, i) => {
    const start = cuts[i],
      middle = (start + end) / 2,
      still = ranges.find((one) => middle > one.start && middle < one.end),
      // The way through the first screen's zoom is worth seeing when it ends there.
      whole = !still || (to > still.start && to < still.end && still.counts > 0.2);
    return { start, end, long: (end - start) * (whole ? 1 : still.counts) };
  });
  return to < from ? pieces.reverse() : pieces;
}

/** Glides to `to`. `lands` runs when it gets there, not when somebody stops it. */
export function glide(to: number, lands: () => void = () => undefined) {
  stop();
  const from = scrollY,
    jump = (y: number) => scrollTo({ top: y, behavior: "instant" });
  if (calm || Math.abs(to - from) < 2 || document.hidden) {
    jump(to);
    lands();
    return;
  }
  const pieces = piecesOf(from, to),
    long = pieces.reduce((sum, one) => sum + one.long, 0),
    ms = clamp(620 + (110 * long) / innerHeight, 700, 1400),
    hears = new AbortController();
  let start = 0,
    asked = 0;
  const end = (there: boolean) => {
    if (hears.signal.aborted) return;
    hears.abort();
    cancelAnimationFrame(asked);
    stop = () => undefined;
    on = false;
    if (there) lands();
    const go = once;
    once = [];
    for (const one of [...go, ...always]) one();
  };
  stop = () => end(false);
  stopOthers();
  on = true;
  for (const what of ["wheel", "touchstart", "pointerdown"]) addEventListener(what, stop, { passive: true, capture: true, signal: hears.signal });
  // Only the window's own: a film sends one too as it loads, and would stop the page half way.
  addEventListener("resize", stop, { signal: hears.signal });
  addEventListener("keydown", ({ repeat }) => !repeat && stop(), { capture: true, signal: hears.signal });
  const tick = (now: number) => {
    start ||= now;
    const t = (now - start) / ms;
    if (t >= 1) {
      jump(to);
      end(true);
      return;
    }
    let left = soft(t) * long;
    const piece = pieces.find((one) => left <= one.long || ((left -= one.long), false));
    if (piece) {
      const part = piece.long ? left / piece.long : 1,
        far = (piece.end - piece.start) * part;
      jump(to > from ? piece.start + far : piece.end - far);
    } else jump(to);
    asked = requestAnimationFrame(tick);
  };
  asked = requestAnimationFrame(tick);
}
