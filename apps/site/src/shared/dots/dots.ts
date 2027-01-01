// The floor of dots behind a key. It stands still until the key is pressed: then a wave of light runs out from it.
import "./dots.css";
import { h } from "../dom.ts";
import type { Look } from "../look/look.ts";
import { lookNow, onLook } from "../look/theme.ts";
import { clamp } from "../math.ts";
import { heavy } from "../heavy.ts";
import { calm } from "../window.ts";

/** A colour as its red, green and blue with a blank between them, or one for each way from the key. */
export type Light = string | ((way: number) => string);
/** The light with no colour of its own: the page's ink. */
const INK: Record<Look, string> = { light: "11 11 12", dark: "255 255 255" };
type Wave = { x: number; y: number; from: number; light?: Light };

/** From dot to dot, how large one is at rest and in the light, and how strong, in pixels and parts of 1. */
const GAP = 26,
  ROUND = { rests: 1.1, lit: 1.6 },
  STRONG = { rests: 0.1, lit: 0.75 };
/** Over how many pixels the floor fades in at its top and its foot, and round the words that lie on it. */
const ENDS = 150,
  WORDS = { free: 8, fade: 40 };
/** How long a wave runs, in ms, and how fast, in pixels for each. Its front is short, and its tail long. The floor is seen a little from above. */
const WAVE = { long: 2000, fast: 0.95, front: 24, tail: 130, flat: 1.12 };

/** The colours of a light that goes round its key: `colours` from the right on, clockwise. Each flows into the next. */
export function ring(...colours: number[][]): Light {
  return (way) => {
    const at = ((way / (2 * Math.PI) + 1) % 1) * colours.length,
      i = Math.floor(at),
      part = at - i,
      soft = part * part * (3 - 2 * part),
      next = colours[(i + 1) % colours.length];
    return colours[i].map((one, n) => Math.round(one + (next[n] - one) * soft)).join(" ");
  };
}
/** How strong the light of a wave is, `past` pixels outside its front. */
const shape = (past: number) => (past > 0 ? Math.exp(-((past / WAVE.front) ** 2)) : Math.exp(past / WAVE.tail));

/** Lays the floor behind `host`, but not under its `words`. Gives back what sends a wave out from a key. */
export function dots(host: HTMLElement, words: () => Element[]) {
  const canvas = h("canvas", { class: "dots", "aria-hidden": "true" }),
    paper = canvas.getContext("2d")!;
  let waves: Wave[] = [],
    runs = false,
    floor: { x: number; y: number; free: number }[] = [],
    ink = INK[lookNow()];
  host.prepend(canvas);

  /** Where the dots are and how much of each shows. Worked out once for each size, and for each wave: the words may have changed. */
  function lay() {
    const wide = canvas.clientWidth,
      high = canvas.clientHeight,
      sharp = Math.min(2, devicePixelRatio),
      from = canvas.getBoundingClientRect(),
      range = document.createRange(),
      taken = words().map((one) => {
        range.selectNodeContents(one);
        const { left, top, right, bottom } = range.getBoundingClientRect();
        return [left - from.left, top - from.top, right - from.left, bottom - from.top];
      });
    const size = { width: Math.round(wide * sharp), height: Math.round(high * sharp) };
    if (canvas.width !== size.width || canvas.height !== size.height) Object.assign(canvas, size);
    paper.setTransform(sharp, 0, 0, sharp, 0, 0);
    floor = [];
    for (let y = GAP / 2; y < high; y += GAP)
      for (let x = (wide % GAP) / 2; x < wide; x += GAP) {
        const clears = taken.map(
            ([left, top, right, foot]) => (Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - foot)) - WORDS.free) / WORDS.fade,
          ),
          free = Math.min(1, y / ENDS) * Math.min(1, (high - y) / ENDS) * clamp(Math.min(1, ...clears));
        if (free > 0.02) floor.push({ x, y, free });
      }
  }
  function draw(now: number) {
    paper.clearRect(0, 0, canvas.width, canvas.height);
    waves = waves.filter(({ from }) => now - from < WAVE.long);
    for (const { x, y, free } of floor) {
      let lit = 0,
        light: string = ink;
      for (const wave of waves) {
        const [dx, dy, age] = [x - wave.x, y - wave.y, now - wave.from],
          strong = shape(Math.hypot(dx, dy * WAVE.flat) - age * WAVE.fast) * (1 - age / WAVE.long);
        if (strong <= lit) continue;
        lit = strong;
        light = (typeof wave.light === "function" ? wave.light(Math.atan2(dy, dx)) : wave.light) ?? ink;
      }
      paper.fillStyle = `rgb(${light} / ${((STRONG.rests + STRONG.lit * lit) * free).toFixed(3)})`;
      paper.beginPath();
      paper.arc(x, y, ROUND.rests + ROUND.lit * lit, 0, 7);
      paper.fill();
    }
    runs = waves.length > 0;
    if (runs) requestAnimationFrame(draw);
  }
  const still = () => runs || draw(performance.now());
  heavy(host, {
    near: () =>
      new ResizeObserver(() => {
        lay();
        still();
      }).observe(canvas),
  });
  onLook(async (next) => () => {
    ink = INK[next];
    still();
  });

  /** A wave from the middle of `key`, in its own light, or in the page's. */
  return (key: Element, light?: Light) => {
    if (calm) return;
    lay();
    const { left, top, width, height } = key.getBoundingClientRect(),
      from = canvas.getBoundingClientRect();
    waves.push({ x: left - from.left + width / 2, y: top - from.top + height / 2, from: performance.now(), light });
    if (runs) return;
    runs = true;
    requestAnimationFrame(draw);
  };
}
