// The cycle of the rotary machine, and how it changes when one of its steps takes longer.

/** How long the ruler is, in seconds: it has room for the longest cycle. */
export const RULER = 6.2;
/** A place on the ruler, for a style. */
export const onRuler = (seconds: number) => `${((seconds / RULER) * 100).toFixed(3)}%`;

/** The step that changes: how long it takes at first, with the scroll, and at least and at most by hand. Its id is the one in the machine's motion. */
export const STEP = { id: "st20", first: 1.5, longer: 2.4, least: 0.8, most: 3 } as const;
const FIRST_CYCLE = 4.5,
  OWN_FROM = 0.8;

/** From when until when, in seconds. What `waits` for the step that changes moves back with it, and `own` is that step itself. */
type Bar = readonly [from: number, to: number, then?: "waits" | "own"];
type Row = { id: string; /** What it does, and how far. */ kind: "slide" | "turn"; far: string; hue: string; /** Where it is in the picture: left, top, width and height, as shares of it. */ place: readonly number[]; bars: readonly Bar[] };

/** The steps of a gripper that takes a part from its tray to the table. */
const PLACES: Bar[] = [
  [0.1, 0.45],
  [0.6, 0.95],
  [0.95, 1.45],
  [1.45, 1.8],
  [1.95, 2.3],
  [2.3, 2.8],
];
/** Their names are in words.ts. */
export const ROWS = [
  { id: "load", kind: "slide", far: "250 mm", hue: "violet", place: [0.31833, 0.48125, 0.03292, 0.0224], bars: PLACES },
  { id: "bush", kind: "slide", far: "250 mm", hue: "teal", place: [0.30292, 0.23542, 0.1, 0.24948], bars: PLACES },
  { id: "press", kind: "slide", far: "70 mm", hue: "coral", place: [0.46792, 0.35208, 0.03792, 0.1474], bars: [[0.1, 1.2], [1.7, 2.4]] },
  { id: "cap", kind: "slide", far: "250 mm", hue: "blue", place: [0.55417, 0.45156, 0.03917, 0.04115], bars: PLACES },
  { id: "tool", kind: "slide", far: "100 mm", hue: "pink", place: [0.58542, 0.32344, 0.11792, 0.23333], bars: [[0.1, 0.6], [2.8, 3.3, "waits"]] },
  { id: "screws", kind: "slide", far: "40 mm", hue: "cyan", place: [0.58625, 0.38177, 0.09875, 0.12604], bars: [[0.6, 0.8], [OWN_FROM, OWN_FROM + STEP.first, "own"], [2.4, 2.8, "waits"]] },
  { id: "unload", kind: "slide", far: "250 mm", hue: "violet", place: [0.19792, 0.23281, 0.51208, 0.39479], bars: [[0.1, 0.6], [0.6, 0.95], [1.1, 1.45], [1.45, 1.95], [1.95, 2.3], [2.45, 2.8]] },
  { id: "table", kind: "turn", far: "45°", hue: "teal", place: [0.31542, 0.50417, 0.31833, 0.175], bars: [[3.4, 4.5, "waits"]] },
] as const satisfies readonly Row[];
export const cycleWith = (step: number) => FIRST_CYCLE + step - STEP.first;
export const cyclesPerHour = (step: number) => Math.round(3600 / cycleWith(step));
/** A time as the panel writes it, the same in every language. */
export const inSeconds = (time: number) => `${time.toFixed(1)} s`;
/** Where a bar stands while that step takes `step` seconds. */
export function barWith([from, to, then]: Bar, step: number) {
  const more = step - STEP.first;
  return { from: then === "waits" ? from + more : from, to: then ? to + more : to };
}
/** The last moment of that step. */
export const endOfStep = (step: number) => OWN_FROM + step - 0.02;
/** The clip that shows the cycle with this step. A length of the visitor's own has none. */
export const clipWith = (step: number) => (Math.abs(step - STEP.first) < 0.02 ? "first" : Math.abs(step - STEP.longer) < 0.02 ? "longer" : undefined);
