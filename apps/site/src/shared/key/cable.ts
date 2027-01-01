// The light inside a cable: a short piece of lit cable runs along its way, once. The lit picture lies exactly over the cable and never moves; only a small soft
// window moves over it. Both are layers with a transform, so nothing is drawn anew on the way.
import { h } from "../dom.ts";
import { type Look, LOOKS } from "../look/look.ts";
import { isShown, unpack } from "../look/theme.ts";
import { calm } from "../window.ts";
import "./cable.css";

/** How long the piece is, in widths of the cable, and where its brightest point is. */
const LONG = 8.4,
  BRIGHT = 0.867,
  STEPS = 64;
type Point = readonly [number, number];
/** All in hundredths of the picture's width. */
type Cable = {
  /** Where the lit picture lies: left, top, width, height. */
  box: number[];
  /** Half the cable's width. */
  half: number;
  way: number[][];
  /** How many points wide the sharp file is. */
  px: number;
};
type Options = { cable: Cable; /** The lit picture's file. */ file: (look: Look, size: "small" | "large") => string; /** How wide the whole picture is shown. */ sizes: string; ms?: number };

/** The way in even steps, each with its direction. It goes on a little before the start and after the end, so the whole piece comes and goes. */
function stepsOf({ way, half }: Cable) {
  const points = way as unknown as Point[],
    far = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1])),
    whole = far.reduce((sum, one) => sum + one, 0),
    long = LONG * half * 2;
  const at = (s: number) => {
    let i = 0,
      left = s;
    while (i < far.length - 1 && left > far[i]) left -= far[i++];
    const [a, b] = [points[i], points[i + 1]],
      share = left / far[i];
    return { x: a[0] + (b[0] - a[0]) * share, y: a[1] + (b[1] - a[1]) * share };
  };
  let turned = 0;
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const s = (i / STEPS) * (whole + long),
      head = at(s),
      tail = at(s - long * 0.7),
      turn = (Math.atan2(head.y - tail.y, head.x - tail.x) * 180) / Math.PI;
    // It never turns the long way round.
    turned = turn - 360 * Math.round((turn - turned) / 360);
    return { ...head, turn: turned };
  });
}

/** Lays the light of a cable in `host`, which is as wide as the picture with the cable and starts at its top left corner. */
export function cableLight(host: HTMLElement, { cable, file, sizes, ms = 1150 }: Options) {
  const [x, y, width, height] = cable.box,
    steps = stepsOf(cable),
    pictures = LOOKS.map((look) =>
      h("img", {
        class: `on-${look}`,
        srcset: `${file(look, "small")} ${Math.round(cable.px / 2)}w, ${file(look, "large")} ${cable.px}w`,
        sizes: `calc((${sizes}) * ${(width / 100).toFixed(4)})`,
        alt: "",
        decoding: "async",
        loading: "lazy",
      }),
    ),
    lit = h("div", { class: "cable-lit" }, ...pictures),
    pane = h("div", { class: "cable-pane" }, lit);
  host.append(h("div", { class: "cable", "aria-hidden": "true" }, pane));

  let runs: Animation[] = [],
    laid: { at: number; pane: string[]; lit: string[] } | undefined;
  /** The sizes and the whole way, worked out before the first press. So the lit picture is already drawn when the light starts. */
  function lay() {
    if (!host.clientWidth || laid?.at === host.clientWidth) return;
    const one = host.clientWidth / 100,
      long = LONG * cable.half * 2 * one,
      high = cable.half * 2 * 8 * one,
      px = (value: number) => `${value.toFixed(2)}px`,
      bright = `${px(long * BRIGHT)}, ${px(high / 2)}`;
    Object.assign(pane.style, { width: `${long}px`, height: `${high}px` });
    Object.assign(lit.style, { width: `${width * one}px`, height: `${height * one}px` });
    // The pane goes along and turns, and the picture in it goes back by just as much. Each part of the one is the other way round in the other, so between
    // two steps they still fit.
    laid = {
      at: host.clientWidth,
      pane: steps.map((to) => `translate(${px(to.x * one)}, ${px(to.y * one)}) rotate(${to.turn.toFixed(3)}deg) translate(-${px(long * BRIGHT)}, -${px(high / 2)})`),
      lit: steps.map((to) => `translate(${bright}) rotate(${(-to.turn).toFixed(3)}deg) translate(${px((x - to.x) * one)}, ${px((y - to.y) * one)})`),
    };
    pane.style.transform = laid.pane[STEPS / 2];
    lit.style.transform = laid.lit[STEPS / 2];
  }
  return {
    lay,
    /** Gets its picture there and unpacked before the first press. */
    ready: () => unpack(pictures.filter(isShown)),
    run(delay = 0) {
      if (calm) return;
      for (const one of runs) one.cancel();
      lay();
      if (!laid) return;
      const time = { duration: ms, delay, easing: "cubic-bezier(.36, .36, .55, 1)", fill: "backwards" as const };
      runs = [pane.animate({ transform: laid.pane }, time), lit.animate({ transform: laid.lit }, time), pane.animate({ opacity: [1, 1] }, { duration: ms, delay })];
    },
  };
}
