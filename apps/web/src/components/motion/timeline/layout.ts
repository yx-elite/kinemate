import { AWAY, GROUND, type MotionFile, type MotionStep, ownerOf, type Start, type StepTime, waitingOn } from "@kinemate/schema";


/** One row of the timeline: a belt, a group that slides or turns, or a carried thing, with its steps first to last. */
export type Row = { id: string; name: string; kind: "belt" | "slide" | "turn" | "carried"; steps: MotionStep[] };
/** The heading over the rows of what the machine carries. */
export const CARRIED = "Carried";
/** Rows under one heading: the belts, a station, the groups near none, or what the machine carries. */
export type Section = { name: string; rows: Row[] };

/** Where something stands, in mm in the drawing's frame. */
type Point = readonly [number, number, number];

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The timeline's rows under their headings: the belts first, then each station with the groups
 * nearest to it, as `middles` places them, then the groups the 3D view hasn't placed yet, then what
 * the machine carries: a carried thing's row holds the steps that pass it on, and shows who holds
 * it. Rows go by when they first move, and those that never move last; carried things keep the
 * file's order. A heading with no rows is left out.
 */
export function sectionsOf(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, times: ReadonlyMap<string, StepTime>, middles?: ReadonlyMap<string, Point>): Section[] {
  const stepsOf = new Map<string, MotionStep[]>();
  for (const step of motion.steps) {
    const owner = ownerOf(step);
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
  sections.push({ name: CARRIED, rows: motion.groups.filter((group) => group.kind === "carried").map((group) => rowOf(group.id, group.name, "carried")) });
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
 * latest end or start before it, or from the start of the cycle, in steps of `NUDGE`. Never after or
 * with a step that waits for it, which would make a loop.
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
  const before = anchors.filter((anchor) => anchor.at <= at && !("first" in anchor.start)).sort((a, b) => b.at - a.at || b.rank - a.rank)[0] ?? anchors[0];
  return waiting(before.start, roundTo(at - before.at, NUDGE));
}

/**
 * The start rule for a new step at `seconds`: after the step that ends last before then, waiting
 * the rest, or from the start of the cycle with a wait when no step ends before then.
 */
export function startAtTime(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, seconds: number): Start {
  const at = Math.max(0, seconds);
  const before = steps.filter((step) => (times.get(step.id)?.end ?? Infinity) <= at + EPSILON).sort((a, b) => times.get(b.id)!.end - times.get(a.id)!.end)[0];
  return before ? waiting({ after: before.id }, roundTo(at - times.get(before.id)!.end, NUDGE)) : waiting({ first: true }, roundTo(at, NUDGE));
}

/** A step's start rule waiting `wait` seconds, or not at all at 0. */
export function waiting(start: Start, wait: number): Start {
  const rule = { ...start };
  delete rule.wait;
  return wait > 0 ? { ...rule, wait: Number(wait.toFixed(2)) } : rule;
}

/** A step's start rule with its wait `by` seconds longer or shorter, never below none. */
export const nudged = (start: Start, by: number): Start => waiting(start, Math.max(0, (start.wait ?? 0) + by));

/** A name for a new step of `owner` that no step has yet, such as "stop1-2". */
export function newStepId(steps: readonly MotionStep[], owner: string): string {
  const taken = new Set(steps.map((step) => step.id));
  const base = owner.slice(0, 36);
  for (let n = 1; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** How long a step you add takes at first, in seconds. */
export const NEW_STEP_TIME = 0.5;

/** Where a group stands at `seconds`, in mm or degrees: where its last move that started by then goes, or where the drawing shows it. */
export function positionAt(motion: Pick<MotionFile, "groups" | "steps">, times: ReadonlyMap<string, StepTime>, group: string, seconds: number): number {
  const moves = motion.steps.filter((step): step is Extract<MotionStep, { do: "move" }> => step.do === "move" && step.group === group && (times.get(step.id)?.start ?? Infinity) <= seconds + EPSILON);
  const last = moves.sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start).at(-1);
  const found = motion.groups.find((other) => other.id === group);
  return last?.to ?? (found && found.kind !== "carried" ? found.modelledAt : 0);
}

/**
 * A step you add on `row` at `seconds`: yours, not approved, half a second long, starting then. A
 * slide or a turn goes to the other end of its travel from where it stands then; a belt runs; a
 * carried thing passes on from `holder`, who holds it then: back into the machine when it is away,
 * else to the first belt or group that doesn't hold it, which you then change on its card.
 */
export function newStep(motion: Pick<MotionFile, "belts" | "groups" | "steps">, times: ReadonlyMap<string, StepTime>, row: Pick<Row, "id" | "kind">, seconds: number, holder?: string): MotionStep {
  const set = { id: newStepId(motion.steps, row.id), start: startAtTime(motion.steps, times, seconds), time: NEW_STEP_TIME, by: "you" as const };
  if (row.kind === "belt") return { ...set, do: "run", belt: row.id };
  if (row.kind === "carried") {
    const others = [...motion.groups.filter((found) => found.kind !== "carried"), ...motion.belts].map((found) => found.id).filter((id) => id !== holder);
    const home = motion.groups.find((found) => found.id === row.id);
    return { ...set, do: "pass", thing: row.id, to: holder === AWAY ? ((home?.kind === "carried" ? home.on : undefined) ?? GROUND) : (others[0] ?? GROUND) };
  }
  const group = motion.groups.find((found) => found.id === row.id);
  const travel = group && group.kind !== "carried" ? group.travel : 0;
  return { ...set, do: "move", group: row.id, to: positionAt(motion, times, row.id, seconds) < travel / 2 ? travel : 0, profile: "smooth" };
}
