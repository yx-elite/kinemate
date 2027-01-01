import { AWAY, carriedThings, GROUND, type MotionChange, type MotionFile, type MotionStep, ownerOf, type Start, standsAt, type StepTime, waitingOn, waitsFor } from "@kinemate/schema";
import { t } from "@kinemate/words";

/** One row of the timeline: a belt, a group that slides or turns, or a carried thing, with its steps first to last. */
export type Row = {
  id: string;
  name: string;
  kind: "belt" | "slide" | "turn" | "carried";
  steps: MotionStep[];
  /** For a pulley that turns with its belt and has no steps of its own: that belt's id. */
  follows?: string;
  /** Its name without the words every row of its section starts with, such as "J2 lower arm" under "Robot". */
  short?: string;
};
/** Rows under one heading: the belts, a station, an arm, the groups near none, or what the machine carries (`carried`). */
export type Section = { name: string; carried?: true; rows: Row[] };

const capital = (words: string) => words.replace(/^./, (letter) => letter.toUpperCase());

/** The same rows, with those that rest in this cycle under one heading at the end: another cycle of the machine moves them. */
export function restingLast(sections: readonly Section[]): Section[] {
  const moving = new Set(sections.flatMap(({ rows }) => rows.flatMap(({ id, steps }) => (steps.length > 0 ? [id] : []))));
  const rests = (row: Row) => row.kind !== "carried" && row.steps.length === 0 && !(row.follows && moving.has(row.follows));
  const left = sections.map((section) => ({ ...section, rows: section.rows.filter((row) => !rests(row)) })).filter(({ rows }) => rows.length > 0);
  const resting = sections.flatMap(({ rows }) => rows.filter(rests));
  return resting.length > 0 ? [...left, { name: t("timeline.sections.atRest"), rows: resting }] : left;
}

/** The words every name starts with, whole words only: "Robot" for "Robot J1" and "Robot J2". */
function sharedStart(names: readonly string[]): string {
  const [first, ...others] = names.map((name) => name.split(" "));
  if (!first || others.length === 0) return "";
  let count = 0;
  while (count < first.length - 1 && others.every((name) => name[count] === first[count] && name.length > count + 1)) count++;
  return first.slice(0, count).join(" ");
}

/** How many groups must stand one on another before they are an arm: a slide with a turn on it is just a station's. */
const ARM = 3;

/**
 * The arms of a machine: groups mounted one on another at least three deep, such as a robot's joints or a
 * gantry's axes, with all that is mounted on them, from the foot to the tool. An arm is named by the
 * words its moving joints' names share at their start, or by its foot. A pulley that only turns with
 * its belt is no joint.
 */
export function armsOf({ groups, steps }: Pick<MotionFile, "groups" | "steps">): { root: string; name: string; members: Mover[] }[] {
  const moves = new Set(steps.flatMap((step) => (step.do === "move" ? [step.group] : [])));
  const movers = new Map(groups.flatMap((group) => (group.kind === "carried" || onlyFollows(group, moves) ? [] : [[group.id, group] as const])));
  /** The groups `group` stands on, itself first and the foot last. A mount that goes round is cut. */
  const under = (group: Mover) => {
    const line = [group];
    for (let next = group.on === undefined ? undefined : movers.get(group.on); next && !line.includes(next); next = next.on === undefined ? undefined : movers.get(next.on)) line.push(next);
    return line;
  };
  const byRoot = new Map<string, { group: Mover; deep: number }[]>();
  for (const group of movers.values()) {
    const line = under(group);
    const root = line.at(-1)!.id;
    byRoot.set(root, [...(byRoot.get(root) ?? []), { group, deep: line.length }]);
  }
  return [...byRoot].flatMap(([root, found]) => {
    if (!found.some(({ deep }) => deep >= ARM)) return [];
    const members = found.sort((a, b) => a.deep - b.deep).map(({ group }) => group);
    const moving = members.filter((member) => moves.has(member.id));
    return [{ root, name: sharedStart((moving.length > 1 ? moving : members).map((member) => member.name)) || movers.get(root)!.name, members }];
  });
}
type Mover = Exclude<MotionFile["groups"][number], { kind: "carried" }>;

/** Whether a group is a pulley that only turns with its belt: none of the steps in `moves` turns it. */
const onlyFollows = (group: Mover, moves: ReadonlySet<string>) => group.kind === "turn" && group.drivenBy !== undefined && !moves.has(group.id);

/** Where something stands, in mm in the drawing's frame. */
type Point = readonly [number, number, number];

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The timeline's rows under their headings: the belts first, then each station with the groups
 * nearest to it, as `middles` places them, then the groups the 3D view hasn't placed yet, then what
 * the machine carries: a carried thing's row holds the steps that pass it on, and shows who holds
 * it, with the pulleys that only turn with their belt (`drivenBy`, with no steps of their own) just
 * before it, each its own row, in the order of their belts. Rows go by when they first move, and those that
 * never move last; carried things keep the file's order. The joints of an arm (see `armsOf`) stay
 * together under a heading of their own, after the station the arm stands at, from its foot to its
 * tool. A heading with no rows is left out, and one whose name is taken gets a number, as two
 * stations may share a name, or an arm and its station.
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

  const sections: Section[] = [{ name: t("timeline.sections.belts"), rows: byStart(motion.belts.map((belt) => rowOf(belt.id, belt.name, "belt"))) }];
  const atStation = motion.stations.map((station): Section => ({ name: station.name, rows: [] }));
  const unplaced: Section = { name: t(motion.stations.length ? "timeline.sections.noStation" : "timeline.sections.movingGroups"), rows: [] };
  const coupled: Section = { name: t("timeline.sections.pulleys"), rows: [] };
  const nearestStation = (id: string) => {
    const middle = middles?.get(id);
    return middle === undefined ? -1 : motion.stations.reduce((best, station, at) => (best < 0 || distance(middle, station.at) < distance(middle, motion.stations[best].at) ? at : best), -1);
  };
  const arms = armsOf(motion);
  const inArm = new Set(arms.flatMap((arm) => arm.members.map((member) => member.id)));
  const armsAt = new Map<number, Section[]>();
  for (const { root, name, members } of arms) {
    const rows = members.map((member): Row => ({ ...rowOf(member.id, member.name, member.kind), ...(member.name.startsWith(`${name} `) && { short: capital(member.name.slice(name.length + 1)) }) }));
    const at = nearestStation(root);
    armsAt.set(at, [...(armsAt.get(at) ?? []), { name, rows: [...rows.filter((row) => row.steps.length > 0), ...rows.filter((row) => row.steps.length === 0)] }]);
  }
  for (const group of motion.groups) {
    if (group.kind === "carried" || inArm.has(group.id)) continue;
    const row = rowOf(group.id, group.name, group.kind);
    if (group.kind === "turn" && group.drivenBy && row.steps.length === 0) {
      coupled.rows.push({ ...row, follows: group.drivenBy.belt });
      continue;
    }
    const nearest = nearestStation(group.id);
    (nearest < 0 ? unplaced : atStation[nearest]).rows.push(row);
  }
  atStation.forEach((section, at) => sections.push({ ...section, rows: byStart(section.rows) }, ...(armsAt.get(at) ?? [])));
  sections.push(...(armsAt.get(-1) ?? []), { ...unplaced, rows: byStart(unplaced.rows) });
  const beltAt = new Map(motion.belts.map((belt, at) => [belt.id, at]));
  coupled.rows.sort((a, b) => (beltAt.get(a.follows!) ?? Infinity) - (beltAt.get(b.follows!) ?? Infinity) || a.name.localeCompare(b.name));
  sections.push(coupled);
  sections.push({ name: t("timeline.sections.carried"), carried: true, rows: carriedThings(motion.groups).map((thing) => rowOf(thing.id, thing.name, "carried")) });
  const names = new Set<string>();
  return sections.flatMap((section) => {
    if (section.rows.length === 0) return [];
    let { name } = section;
    for (let n = 2; names.has(name); n++) name = `${section.name} ${n}`;
    names.add(name);
    return [{ ...section, name }];
  });
}

/** The steps in the order they start, as the step list numbers them: by start, then as the file lists them. */
export function stepOrder(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>): MotionStep[] {
  return steps
    .map((step, at) => ({ step, at }))
    .sort((a, b) => (times.get(a.step.id)?.start ?? 0) - (times.get(b.step.id)?.start ?? 0) || a.at - b.at)
    .map(({ step }) => step);
}

/**
 * The steps of a row to draw between `from` and `to` seconds, each with its place in the row: those
 * that run then, and the one before a wait that goes on then. The row goes by start. A row that
 * fades out can still hold a step the motion has no longer: it has no time any more, and is left out.
 */
export function stepsNear(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, from: number, to: number): { step: MotionStep; at: number; start: number; end: number }[] {
  return steps.flatMap((step, at) => {
    const time = times.get(step.id);
    if (!time) return [];
    const until = Math.max(time.end, times.get(steps[at + 1]?.id ?? "")?.start ?? 0);
    return until >= from && time.start <= to ? [{ step, at, ...time }] : [];
  });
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

/**
 * Sorted unique timestamps at which `phaseAt(seconds, times)` can change (`start - EPSILON` and
 * `end - EPSILON`). Between any two consecutive entries, the running/done sets are guaranteed constant.
 */
export function phaseBoundaries(times: ReadonlyMap<string, StepTime>): number[] {
  const raw: number[] = [];
  for (const { start, end } of times.values()) {
    raw.push(start - EPSILON, end - EPSILON);
  }
  raw.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const value of raw) {
    if (unique.length === 0 || unique.at(-1) !== value) unique.push(value);
  }
  return unique;
}

/** The half-open interval `[low, high)` around `seconds` within which `phaseAt` stays constant. */
export function phaseWindow(bounds: readonly number[], seconds: number): { low: number; high: number } {
  let lo = 0;
  let hi = bounds.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (bounds[mid] <= seconds) lo = mid + 1;
    else hi = mid;
  }
  return { low: lo > 0 ? bounds[lo - 1] : -Infinity, high: lo < bounds.length ? bounds[lo] : Infinity };
}

/** How far apart the ruler's labels stand at least, in pixels. */
const LABELS_APART = 56;

/**
 * Seconds between the ruler's marks, so marks stand at least `LABELS_APART` pixels apart at
 * `perSecond`, more than none. Past ten minutes a mark is 1, 2 or 5 times a power of ten, so a long cycle or
 * target still gets only as many marks as fit.
 */
export function tickEvery(perSecond: number): number {
  for (const every of [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (every * perSecond >= LABELS_APART) return every;
  const ten = 10 ** Math.floor(Math.log10(LABELS_APART / perSecond));
  return [1, 2, 5].map((times) => times * ten).find((every) => every * perSecond >= LABELS_APART) ?? 10 * ten;
}

/** The small marks between two of the ruler's labels, by how far the labels stand apart, in seconds. */
const MINOR: Readonly<Record<number, number>> = { 0.1: 0.05, 0.2: 0.1, 0.5: 0.1, 1: 1 / 3, 2: 1, 5: 1, 10: 5, 15: 5, 30: 10, 60: 30, 120: 60, 300: 60, 600: 300 };

/**
 * The ruler's marks at `perSecond` pixels a second, which grows as you zoom in: a label every `major`
 * seconds, never crowded (see `tickEvery`), and a small mark every `minor` seconds between them, such
 * as a label each second with two small marks between, at each third.
 */
export function rulerMarks(perSecond: number): { major: number; minor: number } {
  const major = tickEvery(perSecond);
  return { major, minor: MINOR[major] ?? major / 2 };
}

/** How far you may zoom in on a ruler that fits its cycle at `fit` pixels a second: until a label stands at each tenth of a second, and never out past the fit. */
export function zoomMost(fit: number): number {
  return fit > 0 ? Math.max(1, (LABELS_APART / 0.1) / fit) : 1;
}

/**
 * Where the ruler scrolls to, in pixels, after a zoom from `was` to `now` pixels a second, so the
 * time under the pointer stays under it: `at` is the pointer from the view's left, `scroll` how far
 * it was scrolled, and `pad` the room left of 0 s.
 */
export function scrollAfterZoom(scroll: number, at: number, was: number, now: number, pad: number): number {
  const seconds = was > 0 ? (scroll + at - pad) / was : 0;
  return pad + seconds * now - at;
}

/** The step that starts after `seconds`, or before it, in `order`: where the arrow keys and Next step go. */
export function stepBeside<S extends { id: string }>(order: readonly S[], times: ReadonlyMap<string, StepTime>, seconds: number, way: 1 | -1): S | undefined {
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
 * latest end or start before it, or from the start of the cycle, in steps of `NUDGE`, or for just as
 * long as it takes when `exact`. Never after or with a step that waits for it, which would make a loop.
 */
export function startAt(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, id: string, seconds: number, near: number, exact = false): Start {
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
  return exact ? waiting(before.start, at - before.at, 9) : waiting(before.start, roundTo(at - before.at, NUDGE));
}

/**
 * The changes that take step `id` away. Steps that waited for it keep their exact place in time, each
 * waiting for another step. Each one is placed among the steps as those before it were placed, so
 * two steps never end up waiting for each other.
 */
export function removal(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, id: string): MotionChange[] {
  let rest = steps.filter((other) => other.id !== id);
  const changes: MotionChange[] = [{ change: "remove", id }];
  for (const other of rest.filter((found) => waitsFor(found.start) === id)) {
    const step = { ...other, start: startAt(rest, times, other.id, times.get(other.id)!.start, 1e-9, true) };
    rest = rest.map((found) => (found.id === step.id ? step : found));
    changes.push({ change: "step", step });
  }
  return changes;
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

/** A step's start rule waiting `wait` seconds, to `digits` places, or not at all at 0. */
export function waiting(start: Start, wait: number, digits = 2): Start {
  const rule = { ...start };
  delete rule.wait;
  return wait > 0 ? { ...rule, wait: Number(wait.toFixed(digits)) } : rule;
}

/** A step's start rule with its wait `by` seconds longer or shorter, never below none. */
export const nudged = (start: Start, by: number): Start => waiting(start, Math.max(0, (start.wait ?? 0) + by));

/** A name for a new step of `owner` that no step has yet, such as "stop1-2". */
function newStepId(steps: readonly MotionStep[], owner: string): string {
  const taken = new Set(steps.map((step) => step.id));
  const base = owner.slice(0, 36);
  for (let n = 1; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** How long a step you add takes at first, in seconds. */
const NEW_STEP_TIME = 0.5;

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
    const home = carriedThings(motion.groups).find((found) => found.id === row.id);
    return { ...set, do: "pass", thing: row.id, to: holder === AWAY ? (home?.on ?? GROUND) : (others[0] ?? GROUND) };
  }
  const group = motion.groups.find((found) => found.id === row.id);
  const travel = group && group.kind !== "carried" ? group.travel : 0;
  return { ...set, do: "move", group: row.id, to: standsAt(motion, times, row.id, seconds + EPSILON) < travel / 2 ? travel : 0, profile: "smooth" };
}
