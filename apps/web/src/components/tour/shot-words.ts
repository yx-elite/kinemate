import { above, blocksOf, carriedThings, type ChangedHides, type ChangedShot, dollyOf, hiddenBy, isUnder, type MotionFile, type ShotEnds, type ShotWalk, timing, type TourShot, walkOf } from "@kinemate/schema";
import { factsText, numberText, t } from "@kinemate/words";
import { apart, wordsFor } from "@/components/motion/timeline/words";
import { wentBy } from "@/lib/tour-follow";
import { type MoveKind, moveOf } from "./camera-moves";
import { wayOf } from "./tour-path";

/** One thing a change does to a shot: how it is now, and from what to what, such as "closer" and "3.2 to 1.9 m away". `lasts` is set when that is how long the shot is. */
type Said = { now: string; detail?: string; lasts?: true };
/**
 * A shot a change of Kinora's touched, for a list: its number, or that it is new or gone, its title, and what is
 * different. `detail` is that alone, for a change with one thing to it: from what to what. Only a new shot has
 * `facts`: what it is, each by itself.
 */
export type ShotRow = { id: string; name: string; title: string; says: string; detail?: string; facts?: readonly string[] };
/** What the words need to know: each shot's number on the line now, by its id, and what moves. */
export type ShotNames = { numbers: ReadonlyMap<string, number>; motion: MotionFile | null };

/** Two decimals under one metre or second, one from there. */
const round = (value: number) => (Math.abs(value) < 1 ? Math.round(value * 100) / 100 : Math.round(value * 10) / 10);
const text = (value: number) => numberText(round(value), 2);
const metres = (mm: number) => text(mm / 1000);
/** From how many metres to how many, such as "3.2" and "1.9", and two that lie close together as "1.06" and "1.12". */
const metresTo = (from: number, to: number) => apart(from / 1000, to / 1000, (value, more) => numberText(value, (Math.abs(value) < 1 ? 2 : 1) + more), 0);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A change of distance smaller than this share is no closer and no further. */
const SAME_DISTANCE = 0.05;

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
    /** Undefined for a step that is gone. */
    step: (id: string) => (steps.has(id) ? words.what(steps.get(id)!) : undefined),
  };
}

/** What is different about how the camera of a shot moves and where it stands. */
function cameraSays({ before, after, stood }: Kept, names: ReturnType<typeof namesIn>): Said[] {
  const [had, has]: [MoveKind, MoveKind] = [moveOf(before), moveOf(after)];
  const [was, now] = [walkOf(before), walkOf(after)];
  if (now && was) {
    const [from, to] = [lengthOf(was), lengthOf(now)];
    return [
      ...(was.eye === now.eye ? [] : [{ now: t(now.eye > was.eye ? "tour.changes.higher" : "tour.changes.lower"), detail: t("tour.changes.metres", metresTo(was.eye, now.eye)) }]),
      ...(same(was.points, now.points) ? [] : [{ now: t("tour.changes.anotherWay"), detail: round(from / 1000) === round(to / 1000) ? undefined : t("tour.changes.metres", { from: metres(from), to: metres(to) }) }]),
    ];
  }
  if (now) return [{ now: t("tour.changes.walks"), detail: t("common.metres", { value: metres(lengthOf(now)) }) }];
  const own = dollyOf(after);
  const follows: Said[] = own?.follow !== undefined && own.follow !== dollyOf(before)?.follow ? [{ now: t("tour.changes.follows", { thing: names.thing(own.follow) }) }] : [];
  // A way of its own is how the camera gets to its new view, not a move you would name.
  const moves: Said[] = had === has || has === "way" || has === "follow" ? [] : [{ now: t(`tour.changes.moves.${has}`), detail: t("tour.changes.movesBefore", { move: t(`tour.changes.moves.${had}`) }) }];
  // Another step brings its own view: naming the step says it.
  const framed = ({ parts, from, camera }: TourShot) => (camera ? { camera } : { parts, from });
  if (was) return follows.length + moves.length > 0 ? [...follows, ...moves] : [{ now: t("tour.changes.anotherView") }];
  const along = before.step !== after.step && wentBy(dollyOf(before), own);
  if (same(framed(before), framed(after)) || along) return [...follows, ...moves];
  const [there, here] = [stood ?? dollyOf(before), own];
  const [from, to] = [there && awayOf(there), here && awayOf(here)];
  if (from && to && Math.abs(to / from - 1) > SAME_DISTANCE) return [{ now: t(to < from ? "tour.changes.closer" : "tour.changes.further"), detail: t("tour.changes.distance", metresTo(from, to)) }, ...follows, ...moves];
  return follows.length > 0 ? [...follows, ...moves] : [{ now: t("tour.changes.anotherView") }, ...moves];
}

/** How many different parts a line names, before it only counts them. */
const NAMED = 3;
/** Which parts are out of the picture after a change (`hidden`), and which are in it again (`shown`). */
function hidingSays(hidden: Iterable<string>, shown: Iterable<string>, { thing }: ReturnType<typeof namesIn>): Said[] {
  const say = (all: Iterable<string>, one: "tour.changes.hides" | "tour.changes.shows", many: "tour.changes.hidesParts" | "tour.changes.showsParts"): Said[] => {
    const paths = [...new Set(all)];
    const copies = new Map<string, number>();
    for (const path of paths) copies.set(thing(path), (copies.get(thing(path)) ?? 0) + 1);
    if (copies.size > NAMED) return [{ now: t(many, { count: paths.length }) }];
    return [...copies].map(([part, count]) => ({ now: t(one, { part: count > 1 ? t("tour.changes.copies", { part, count }) : part }) }));
  };
  return [...say(hidden, "tour.changes.hides", "tour.changes.hidesParts"), ...say(shown, "tour.changes.shows", "tour.changes.showsParts")];
}

/** The same for one shot, which shows some of the parts again that the whole tour hides (`shows`). */
function shotHidingSays({ hides: hid = [], shows: showed = [] }: TourShot, { hides = [], shows = [] }: TourShot, names: ReturnType<typeof namesIn>): Said[] {
  const without = (from: readonly string[], list: readonly string[]) => {
    const gone = new Set(list);
    return from.filter((path) => !gone.has(path));
  };
  const wasHidden = hiddenBy({ hides: hid, shows: showed });
  const [hidden, shown] = [without(hides, hid).filter((path) => !wasHidden(path)), without(shows, showed)];
  const [offHidden, offShown] = [without(hid, hides), without(showed, shows)];
  const changed = new Set([...hidden, ...shown, ...offHidden, ...offShown]);
  /** A part leaves its list too when the sub-assembly it sits in hides or shows as a whole: then that alone says it. */
  const alone = (path: string) => !above(path).some((parent) => changed.has(parent));
  return hidingSays([...hidden, ...offShown.filter(alone)], [...shown, ...offHidden.filter(alone)], names);
}

/** What a change of Kinora's does to the whole tour: which parts its film hides from now on, or shows again, in one line. */
export function wholeSays({ before, after, shown = [] }: ChangedHides, motion: MotionFile | null) {
  const was = new Set(before);
  const hidden = (after ?? []).filter((path) => !isUnder(was, path));
  return t("tour.changes.line", { shot: t("tour.changes.whole"), says: saysText(hidingSays(hidden, shown, namesIn(motion))) });
}

/** From how long to how long, or from one time in the cycle to another: "8 to 11 s". */
const secondsTo = (from: number, to: number) => t("common.times.to", { from: text(from), to: text(to) });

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
  if (round(lasts.before) !== round(lasts.after)) says.push({ now: t(lasts.after > lasts.before ? "tour.changes.longer" : "tour.changes.shorter"), detail: secondsTo(lasts.before, lasts.after), lasts: true });
  if (before.step !== after.step) {
    const step = after.step && names.step(after.step);
    says.push({ now: step ? t("tour.changes.startsWith", { step }) : t(after.step ? "tour.changes.startsWithOther" : "tour.changes.startsWithNone") });
  } else if (times.cycle > 0 && !same([before.at, before.cycle], [after.at, after.cycle])) {
    const [was, now] = [before, after].map((shot) => blocksOf([shot], times)[0]!.from) as [number, number];
    const loop = (at: number) => Math.floor((Math.max(0, at) + 1e-6) / times.cycle);
    const clock = (at: number) => round(Math.max(0, at) - loop(at) * times.cycle);
    if (loop(was) !== loop(now)) says.push({ now: t("tour.changes.inCycle", { cycle: loop(now) + 1 }), detail: t("tour.changes.at", { time: text(clock(now)) }) });
    else if (clock(was) !== clock(now)) says.push({ now: t(now > was ? "tour.changes.later" : "tour.changes.earlier"), detail: secondsTo(clock(was), clock(now)) });
  }
  if ((before.transition ?? "glide") !== (after.transition ?? "glide")) says.push({ now: t(`tour.changes.waysIn.${after.transition ?? "glide"}`) });
  if (!same(before.seeThrough, after.seeThrough)) {
    const glass = after.seeThrough;
    says.push({ now: !glass ? t("tour.changes.throughNothing") : glass === "auto" ? t("tour.changes.throughWay") : t("tour.changes.throughParts", { count: glass.length }) });
  }
  says.push(...shotHidingSays(before, after, names));
  if (before.title !== after.title) says.push({ now: t("tour.changes.named", { title: after.title }) });
  if ((before.words ?? "") !== (after.words ?? "")) says.push({ now: t(after.words ? "tour.changes.newWords" : "tour.changes.noWords") });
  return says.length > 0 ? says : [{ now: t("common.asItWas") }];
}

/** One thing with what it was after a comma, or several with that in brackets: "closer, 3.2 to 1.9 m away" or "closer (3.2 to 1.9 m away), cuts in". */
const saysText = (says: readonly Said[]) => factsText(says.flatMap(({ now, detail }) => (!detail ? [now] : says.length === 1 ? [now, detail] : [t("tour.changes.withNumbers", { says: now, numbers: detail })])));

/** What a new shot is: how long it lasts, and for a walk how far it goes and how high the camera is. */
function newFacts(shot: TourShot): string[] {
  const walk = walkOf(shot);
  const seconds = t("when.seconds", { seconds: text(shot.seconds) });
  return walk ? [t("common.metres", { value: metres(lengthOf(walk)) }), seconds, t("tour.changes.high", { height: metres(walk.eye) })] : [seconds];
}

/** Each shot a change of Kinora's touched, as a row for its card. */
export function shotRows(shots: readonly ChangedShot[], { numbers, motion }: ShotNames): ShotRow[] {
  return shots.flatMap((shot): ShotRow[] => {
    const { id, before, after } = shot;
    if (!before && !after) return [];
    const { title } = (before ?? after)!;
    const number = numbers.get(id);
    if (!before) {
      const facts = newFacts(after!);
      return [{ id, name: t(walkOf(after!) ? "tour.changes.newWalk" : "tour.newShot"), title, says: factsText(facts), facts }];
    }
    const says = isKept(shot) ? changeSays(shot, motion) : [];
    const detail = says.length === 1 ? says[0]!.detail : undefined;
    return [{ id, name: number ? t("tour.changes.shot", { number }) : t("tour.changes.titled", { title }), title, says: says.length > 0 ? saysText(says) : t("tour.changes.removed"), ...(detail && { detail }) }];
  });
}

/** A row in one line: "Shot 6: closer, 3.2 to 1.9 m away", or "New walk: Control panel, 4.6 m, 10 s, 1.6 m high". */
export const rowText = ({ name, title, says, facts }: ShotRow) => t("tour.changes.line", { shot: name, says: facts ? factsText([title, says]) : says });

/** What several changed shots have in common, such as "shorter, 15 to 9 s", or null for changes of more than one kind. */
function sharedSays(shots: readonly ChangedShot[], { motion }: ShotNames): string | null {
  const kept = shots.filter(isKept);
  const says = kept.length === shots.length ? kept.map((change) => changeSays(change, motion)) : [];
  const [first] = says[0] ?? [];
  if (!first || !says.every((one) => one.length === 1 && one[0]!.now === first.now)) return null;
  const total = (side: "before" | "after") => kept.reduce((sum, change) => sum + lastsOf(change)[side], 0);
  return first.lasts ? factsText([first.now, secondsTo(total("before"), total("after"))]) : first.now;
}

/**
 * What a change of Kinora's does to the tour, for the card that asks: a headline, which for one shot says it
 * all, for a new one `facts` under it, and for several a row each. Where the headline says what every row
 * would, such as "3 shots: shorter, 15 to 9 s", a row has only its `detail` to say.
 */
export function shotsAsk(shots: readonly ChangedShot[], names: ShotNames): { headline: string; facts?: string; rows: ShotRow[] } {
  const rows = shotRows(shots, names);
  const [only] = rows;
  if (rows.length === 1 && only) return only.facts ? { headline: t("tour.changes.line", { shot: only.name, says: only.title }), facts: only.facts.join(" · "), rows: [] } : { headline: rowText(only), rows: [] };
  const shared = sharedSays(shots, names);
  const count = shots.length;
  return shared === null ? { headline: t("tour.changes.several", { count }), rows } : { headline: t("tour.changes.same", { count, says: shared }), rows: rows.map((row) => ({ ...row, says: "" })) };
}

/** Each shot's number on the tour's line, as its card and the timeline count them, by its id. */
export const numbersOf = (line: readonly TourShot[]): ReadonlyMap<string, number> => new Map(line.map(({ id }, at) => [id, at + 1]));
