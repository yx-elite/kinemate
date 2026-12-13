import { type MotionFile, type MotionStep, type Start, type StepTime, waitingOn } from "@kinemate/schema";

/** One row of the timeline: a belt, or a group that slides or turns, with its steps first to last. */
export type Row = { id: string; name: string; kind: "belt" | "slide" | "turn"; steps: MotionStep[] };
/** Rows under one heading: the belts, a station, or the groups near none. */
export type Section = { name: string; rows: Row[] };

/** Where something stands, in mm in the drawing's frame. */
type Point = readonly [number, number, number];

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The timeline's rows under their headings: the belts first, then each station with the groups
 * nearest to it, as `middles` places them, then the groups the 3D view hasn't placed yet. Carried
 * groups have no row: they ride their belt. Rows go by when they first move, and those that never
 * move last. A heading with no rows is left out.
 */
export function sectionsOf(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, times: ReadonlyMap<string, StepTime>, middles?: ReadonlyMap<string, Point>): Section[] {
  const stepsOf = new Map<string, MotionStep[]>();
  for (const step of motion.steps) {
    const owner = step.do === "move" ? step.group : step.belt;
    stepsOf.set(owner, [...(stepsOf.get(owner) ?? []), step]);
  }
  const firstStart = (row: Row) => (row.steps.length ? Math.min(...row.steps.map((step) => times.get(step.id)?.start ?? 0)) : Infinity);
  const byStart = (rows: Row[]) => rows.sort((a, b) => firstStart(a) - firstStart(b) || a.name.localeCompare(b.name));
  const rowOf = (id: string, name: string, kind: Row["kind"]): Row => ({ id, name, kind, steps: [...(stepsOf.get(id) ?? [])].sort((a, b) => (times.get(a.id)?.start ?? 0) - (times.get(b.id)?.start ?? 0)) });

  const sections: Section[] = [{ name: "Belts", rows: byStart(motion.belts.map((belt) => rowOf(belt.id, belt.name, "belt"))) }];
  const atStation = motion.stations.map((station): Section => ({ name: station.name, rows: [] }));
  const unplaced: Section = { name: motion.stations.length ? "Not at a station" : "Moving groups", rows: [] };
  for (const group of motion.groups) {
    if (group.kind === "carried") continue;
    const row = rowOf(group.id, group.name, group.kind);
    const middle = middles?.get(group.id);
    const nearest = middle === undefined ? -1 : motion.stations.reduce((best, station, at) => (best < 0 || distance(middle, station.at) < distance(middle, motion.stations[best].at) ? at : best), -1);
    (nearest < 0 ? unplaced : atStation[nearest]).rows.push(row);
  }
  for (const section of [...atStation, unplaced]) {
    byStart(section.rows);
    sections.push(section);
  }
  return sections.filter((section) => section.rows.length > 0);
}

/** The steps in the order they start, as the step list numbers them: by start, then as the file lists them. */
export function stepOrder(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>): MotionStep[] {
  return steps
    .map((step, at) => ({ step, at }))
    .sort((a, b) => (times.get(a.step.id)?.start ?? 0) - (times.get(b.step.id)?.start ?? 0) || a.at - b.at)
    .map(({ step }) => step);
}

/** A little before and after a time, so a step that ends where another starts counts as ended. */
const EPSILON = 1e-6;

/** Where the cycle is at `seconds`: the steps that run, and those that are done. */
export function phaseAt(seconds: number, times: ReadonlyMap<string, StepTime>): { running: Set<string>; done: Set<string> } {
  const running = new Set<string>();
  const done = new Set<string>();
  for (const [id, { start, end }] of times) {
    if (end <= seconds + EPSILON) done.add(id);
    else if (start <= seconds + EPSILON) running.add(id);
  }
  return { running, done };
}

/** Seconds between the ruler's marks, so marks stand at least `least` pixels apart at `perSecond`. */
export function tickEvery(perSecond: number, least = 56): number {
  for (const every of [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]) if (every * perSecond >= least) return every;
  return 600;
}

/** The step that starts after `seconds`, or before it, in `order`: where the arrow keys and Next step go. */
export function stepBeside(order: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, seconds: number, way: 1 | -1): MotionStep | undefined {
  const starts = order.map((step) => ({ step, start: times.get(step.id)?.start ?? 0 }));
  if (way === 1) return starts.find(({ start }) => start > seconds + EPSILON)?.step;
  return starts.findLast(({ start }) => start < seconds - EPSILON)?.step;
}

/** The first end of a step after `seconds`, where Pause after each step stops: undefined when no step ends later. */
export function nextEnd(times: ReadonlyMap<string, StepTime>, seconds: number): number | undefined {
  let found: number | undefined;
  for (const { end } of times.values()) if (end > seconds + EPSILON && (found === undefined || end < found)) found = end;
  return found;
}

/** Seconds a dragged step moves in: its wait goes in twentieths of a second. */
export const NUDGE = 0.05;
const roundTo = (value: number, every: number) => Math.round(value / every) * every;

/**
 * The start rule for step `id` dropped at `seconds`. Within `near` seconds of another step's end it
 * starts after that step, of its start with it, and of 0 first. Anywhere else it waits after the
 * latest end or start before it, in steps of `NUDGE`. Never after or with a step that waits for it,
 * which would make a loop.
 */
export function startAt(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, id: string, seconds: number, near: number): Start {
  const blocked = waitingOn(steps, id);
  const anchors: { at: number; start: Start; rank: number }[] = [{ at: 0, start: { first: true }, rank: 0 }];
  for (const step of steps) {
    const time = times.get(step.id);
    if (blocked.has(step.id) || !time) continue;
    anchors.push({ at: time.end, start: { after: step.id }, rank: 2 }, { at: time.start, start: { with: step.id }, rank: 1 });
  }
  const at = Math.max(0, seconds);
  const snapped = anchors.filter((anchor) => Math.abs(anchor.at - at) <= near).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at) || (a.at === 0 ? a.rank - b.rank : b.rank - a.rank))[0];
  if (snapped) return snapped.start;
  const before = anchors.filter((anchor) => anchor.at <= at && !("first" in anchor.start)).sort((a, b) => b.at - a.at || b.rank - a.rank)[0];
  if (!before) return { first: true };
  const wait = roundTo(at - before.at, NUDGE);
  return wait > 0 ? { ...before.start, wait: Number(wait.toFixed(2)) } : before.start;
}

/** A step's start rule waiting `wait` seconds, or not at all at 0. A first step has no wait to change. */
export function waiting(start: Start, wait: number): Start {
  if ("first" in start) return start;
  const rule = { ...start };
  delete rule.wait;
  return wait > 0 ? { ...rule, wait: Number(wait.toFixed(2)) } : rule;
}

/** A step's start rule with its wait `by` seconds longer or shorter, never below none. */
export const nudged = (start: Start, by: number): Start => waiting(start, "first" in start ? 0 : Math.max(0, (start.wait ?? 0) + by));
