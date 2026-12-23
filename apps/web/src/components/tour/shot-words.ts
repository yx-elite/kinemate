import { blocksOf, carriedThings, type ChangedShot, dollyOf, type MotionFile, type ShotEnds, type ShotWalk, timing, type TourShot, type TourTransition, walkOf } from "@kinemate/schema";
import { wordsFor } from "@/components/motion/timeline/words";
import { type MoveKind, moveOf, MOVES } from "./camera-moves";
import { wayOf } from "./tour-path";

/** One thing a change does to a shot: how it is now, and from what to what, such as "closer" and "3.2 to 1.9 m away". */
type Said = { now: string; detail?: string };
/** A shot a change of Kinora's touched, for a list: its number, or that it is new or gone, its title, and what is different. `detail` is that alone, for a change with one thing to it: from what to what. */
export type ShotRow = { id: string; name: string; title: string; says: string; detail?: string };
/** What the words need to know: each shot's number on the line now, by its id, and what moves. */
export type ShotNames = { numbers: ReadonlyMap<string, number>; motion: MotionFile | null };

/** Two decimals under one metre or second, one from there. */
const round = (value: number) => (Math.abs(value) < 1 ? Math.round(value * 100) / 100 : Math.round(value * 10) / 10).toLocaleString("en");
const metres = (mm: number) => round(mm / 1000);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A change of distance smaller than this share is no closer and no further. */
const SAME_DISTANCE = 0.05;
const WAY_IN: Record<TourTransition, string> = { glide: "glides in", cut: "cuts in", fade: "fades in" };

/** How far a camera is from what it looks at, halfway from its start to its end, in mm. */
const awayOf = ({ start, end }: ShotEnds) => (Math.hypot(...start.position.map((at, axis) => at - start.target[axis]!)) + Math.hypot(...end.position.map((at, axis) => at - end.target[axis]!))) / 2;
/** How long a walk is, in mm. */
const lengthOf = (walk: ShotWalk) => wayOf(walk).length * 1000;

/** What a shot follows, looks at or starts with, by name. */
function namesIn(motion: MotionFile | null) {
  const words = wordsFor(motion ?? { belts: [], groups: [] }, motion?.steps ?? []);
  const steps = new Map(motion?.steps.map((step) => [step.id, step]));
  const known = new Map([...(motion?.groups ?? []), ...carriedThings(motion?.groups ?? [])].map(({ id, name }) => [id, name]));
  return {
    thing: (id: string) => known.get(id) ?? id.split("/").at(-1)!.replace(/:\d+$/, ""),
    step: (id: string) => (steps.has(id) ? words.what(steps.get(id)!) : "another step"),
  };
}

/** What is different about how the camera of a shot moves and where it stands. */
function cameraSays({ before, after, stood }: Kept, names: ReturnType<typeof namesIn>): Said[] {
  const [had, has]: [MoveKind, MoveKind] = [moveOf(before), moveOf(after)];
  const [was, now] = [walkOf(before), walkOf(after)];
  if (now && was) {
    const [from, to] = [lengthOf(was), lengthOf(now)];
    return [
      ...(was.eye === now.eye ? [] : [{ now: now.eye > was.eye ? "higher" : "lower", detail: `${metres(was.eye)} to ${metres(now.eye)} m` }]),
      ...(same(was.points, now.points) ? [] : [{ now: "another way", detail: metres(from) === metres(to) ? undefined : `${metres(from)} to ${metres(to)} m` }]),
    ];
  }
  if (now) return [{ now: "walks now", detail: `${metres(lengthOf(now))} m` }];
  const own = dollyOf(after);
  const follows: Said[] = own?.follow !== undefined && own.follow !== dollyOf(before)?.follow ? [{ now: `follows ${names.thing(own.follow)}` }] : [];
  // A way of its own is how the camera gets to its new view, not a move you would name.
  const moves: Said[] = had === has || has === "way" || has === "follow" ? [] : [{ now: MOVES[has].label.toLowerCase(), detail: `was ${MOVES[had].label.toLowerCase()}` }];
  // Another step brings its own view: naming the step says it.
  const framed = ({ parts, from, camera }: TourShot) => (camera ? { camera } : { parts, from });
  if (same(framed(before), framed(after)) || was) return [...follows, ...moves];
  const [there, here] = [stood ?? dollyOf(before), own];
  const [from, to] = [there && awayOf(there), here && awayOf(here)];
  if (from && to && Math.abs(to / from - 1) > SAME_DISTANCE) return [{ now: to < from ? "closer" : "further away", detail: `${metres(from)} to ${metres(to)} m away` }, ...follows, ...moves];
  return follows.length > 0 ? [...follows, ...moves] : [{ now: "another view" }, ...moves];
}

/** A shot that was there before a change of Kinora's and still is. */
type Kept = ChangedShot & { before: TourShot; after: TourShot };
const isKept = (shot: ChangedShot): shot is Kept => shot.before !== null && shot.after !== null;
/** How long the film stays on a shot before and after a change, in seconds. */
const lastsOf = ({ before, after, lasts }: Kept) => ({ before: lasts?.before ?? before.seconds, after: lasts?.after ?? after.seconds });

/** Everything that is different about a shot, the camera first. */
function changeSays(change: Kept, motion: MotionFile | null): Said[] {
  const { before, after } = change;
  const lasts = lastsOf(change);
  const names = namesIn(motion);
  const times = timing(motion?.steps ?? []);
  const says = cameraSays(change, names);
  if (round(lasts.before) !== round(lasts.after)) says.push({ now: lasts.after > lasts.before ? "longer" : "shorter", detail: `${round(lasts.before)} to ${round(lasts.after)} s` });
  if (before.step !== after.step) says.push({ now: after.step ? `starts with ${names.step(after.step)}` : "starts with no step" });
  else if (times.cycle > 0 && !same([before.at, before.cycle], [after.at, after.cycle])) {
    const [was, now] = [before, after].map((shot) => blocksOf([shot], times)[0]!.from) as [number, number];
    const loop = (at: number) => Math.floor((Math.max(0, at) + 1e-6) / times.cycle);
    const clock = (at: number) => round(Math.max(0, at) - loop(at) * times.cycle);
    if (loop(was) !== loop(now)) says.push({ now: `in cycle ${loop(now) + 1}`, detail: `at ${clock(now)} s` });
    else if (clock(was) !== clock(now)) says.push({ now: now > was ? "later" : "earlier", detail: `${clock(was)} to ${clock(now)} s` });
  }
  if ((before.transition ?? "glide") !== (after.transition ?? "glide")) says.push({ now: WAY_IN[after.transition ?? "glide"] });
  if (!same(before.seeThrough, after.seeThrough)) {
    const glass = after.seeThrough;
    says.push({ now: !glass ? "looks through nothing" : glass === "auto" ? "looks through what is in the way" : `looks through ${glass.length === 1 ? "1 part" : `${glass.length} parts`}` });
  }
  if (before.title !== after.title) says.push({ now: `named “${after.title}”` });
  if ((before.words ?? "") !== (after.words ?? "")) says.push({ now: after.words ? "new words" : "no words" });
  return says.length > 0 ? says : [{ now: "set again, as it was" }];
}

/** One thing with what it was after a comma, or several with that in brackets: "closer, 3.2 to 1.9 m away" or "closer (3.2 to 1.9 m away), cuts in". */
const saysText = (says: readonly Said[]) => says.map(({ now, detail }) => (!detail ? now : says.length === 1 ? `${now}, ${detail}` : `${now} (${detail})`)).join(", ");

/** What a new shot is: how long it lasts, and for a walk how far it goes and how high the camera is. */
function newSays(shot: TourShot): string {
  const walk = walkOf(shot);
  const seconds = `${round(shot.seconds)} s`;
  return walk ? `${metres(lengthOf(walk))} m, ${seconds}, ${metres(walk.eye)} m high` : seconds;
}

/** Each shot a change of Kinora's touched, as a row for its card. */
export function shotRows(shots: readonly ChangedShot[], { numbers, motion }: ShotNames): ShotRow[] {
  return shots.flatMap((shot): ShotRow[] => {
    const { id, before, after } = shot;
    if (!before && !after) return [];
    const { title } = (before ?? after)!;
    const number = numbers.get(id);
    if (!before) return [{ id, name: walkOf(after!) ? "New walk" : "New shot", title, says: newSays(after!) }];
    const says = isKept(shot) ? changeSays(shot, motion) : [];
    const detail = says.length === 1 ? says[0]!.detail : undefined;
    return [{ id, name: number ? `Shot ${number}` : `“${title}”`, title, says: says.length > 0 ? saysText(says) : "removed", ...(detail && { detail }) }];
  });
}

/** A row in one line: "Shot 6: closer, 3.2 to 1.9 m away", or "New walk: Control panel, 4.6 m, 10 s, 1.6 m high". */
export const rowText = ({ name, title, says }: ShotRow) => `${name}: ${name.startsWith("New ") ? `${title}, ` : ""}${says}`;

/** What several changed shots have in common, such as "shorter, 15 to 9 s", or null for changes of more than one kind. */
function sharedSays(shots: readonly ChangedShot[], { motion }: ShotNames): string | null {
  const kept = shots.filter(isKept);
  const says = kept.length === shots.length ? kept.map((change) => changeSays(change, motion)) : [];
  const [first] = says[0] ?? [];
  if (!first || !says.every((one) => one.length === 1 && one[0]!.now === first.now)) return null;
  const total = (side: "before" | "after") => round(kept.reduce((sum, change) => sum + lastsOf(change)[side], 0));
  const timed = first.now === "longer" || first.now === "shorter";
  return `${first.now}${timed ? `, ${total("before")} to ${total("after")} s` : ""}`;
}

/**
 * What a change of Kinora's does to the tour, for the card that asks: a headline, which for one shot says it
 * all, for a new one `facts` under it, and for several a row each. Where the headline says what every row
 * would, such as "3 shots: shorter, 15 to 9 s", a row has only its `detail` to say.
 */
export function shotsAsk(shots: readonly ChangedShot[], names: ShotNames): { headline: string; facts?: string; rows: ShotRow[] } {
  const rows = shotRows(shots, names);
  const [only] = rows;
  if (rows.length === 1 && only) return only.name.startsWith("New ") ? { headline: `${only.name}: ${only.title}`, facts: only.says.replaceAll(", ", " · "), rows: [] } : { headline: rowText(only), rows: [] };
  const shared = sharedSays(shots, names);
  return shared === null ? { headline: `Changes to ${shots.length} shots`, rows } : { headline: `${shots.length} shots: ${shared}`, rows: rows.map((row) => ({ ...row, says: "" })) };
}

/** Each shot's number on the tour's line, as its card and the timeline count them, by its id. */
export const numbersOf = (line: readonly TourShot[]): ReadonlyMap<string, number> => new Map(line.map(({ id }, at) => [id, at + 1]));
