import { AT_STATION, type Belt, boxMiddle, cycleOf, cyclesOf, type DrawnBox, editStep, FIRST_CYCLE, type Group, type MotionFile, type MotionStep, newPaths, type Part, type PartsMatch, pinLoops, putCycle, type SavedMotion, startOfCycle, type Station, turnsRound, type Up, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { after, jointMove, type Move, type Point, shift, STILL, turned, undo } from "@kinemate/schema/moves";
import { askReach } from "./ask-reach.ts";
import { namesFor, type Say, sayer } from "./keep-names.ts";
import { matchParts } from "./match-parts.ts";
import { agree, alongTravel, axisAfter, boxAfter, boxOf, type Fate, fatesOf, follows, grouped, heirsOf, holderOf, indexParts, type Mover, named, NEAR, type PartIndex, placeOn, pointAfter, touch, wayAfter, wayOfMost } from "./part-fates.ts";
import { length, minus, tidy } from "./part-pose.ts";
import { fitting, storiesOf, type Story } from "./part-stories.ts";
import { ALIKE, nameOf, type PartList, sizeless } from "./part-tree.ts";

/** Two part lists and what `matchParts` says of them. `up` is the way both stand. */
export type Revisions = { match: PartsMatch; before: PartList; after: PartList; up: Up };

/** The motion on the parts of the newer revision, and what the rest of the work needs to follow it. */
export type KeptMotion = {
  motion: SavedMotion;
  questions: UpdateQuestion[];
  /** The match, with an answer for what it was unsure of, and where it finds an old path. */
  match: PartsMatch;
  find: (old: string) => string | null;
  older: PartIndex;
  newer: PartIndex;
  fates: Map<string, Fate>;
  /** Carries a list of parts, such as the hidden ones, to the newer revision. */
  say: Say;
  /** The old and the new parts the questions are about. Of those in `drawnElsewhere`, only that they moved. */
  asked: Set<string>;
  drawnElsewhere: Set<string>;
  /** Where the whole machine went, and the way that is up in it now. */
  machineWent: Move;
  up: Up;
  /** Where the place in the machine went that `shows` is about: ids of things that move, or old paths. With the whole machine for none, or when they went different ways. */
  wentWith: (shows: readonly string[]) => Move;
};

/** A side of a box that changed by less than this, in mm, is as long as before. */
const SAME_SIZE = 0.1;

/** `work` for each id, worked out once. */
function memo<T>(work: (id: string) => T): (id: string) => T {
  const known = new Map<string, T>();
  return (id) => {
    if (!known.has(id)) known.set(id, work(id));
    return known.get(id)!;
  };
}

/** What both part lists and the motion say, worked out once for every step of `keepMotion`. */
type Facts = ReturnType<typeof factsOf>;
function factsOf({ before, after: list, up }: Revisions, motion: MotionFile) {
  const [older, newer] = [indexParts(before), indexParts(list)];
  const things = new Map<string, Belt | Group>([...motion.belts, ...motion.groups].map((thing) => [thing.id, thing]));
  const movers = new Map(motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const])));
  /** What moves, in the order the 3D view moves it: of two that list a part, the last one moves it. */
  const moving = [...motion.belts.filter((belt) => belt.on), ...movers.values(), ...motion.groups.filter((group) => group.kind === "carried")];
  /** The slide or turn a belt, a slide or a turn is mounted on. */
  const mount = (id: string) => (movers.has(id) || "surface" in things.get(id)! ? things.get(id)!.on : undefined);
  /** Whether `id` rides on `on`, right on it or on something in between. */
  const ridesOn = (id: string, on: string): boolean => {
    const below = things.get(id)?.on;
    return below !== undefined && (below === on || ridesOn(below, on));
  };

  const owner = new Map(moving.flatMap(({ id, parts }) => parts.flatMap(older.under).map((part) => [part, id] as const)));
  const listed = new Map([...things.values()].map(({ id, parts }) => [id, new Set(parts.flatMap(older.under))]));
  /** The parts that go just as a thing goes: not those that something mounted on it moves. */
  const own = memo((id) => {
    const all = [...listed.get(id)!];
    const mine = all.filter((part) => owner.get(part) === id);
    return mine.length > 0 ? mine : all;
  });
  /** Equal for two things drawn with the same shapes, such as the two jaws of a gripper. */
  const drawnAs = memo((id) => [...new Set(own(id).map((part) => older.part.get(part)!.shape))].sort().join(" ") || id);
  /** The box around a thing as it was drawn. */
  const box = memo((id) => boxOf(own(id).map((part) => older.part.get(part)!)));
  const { loops } = pinLoops(movers, new Set(motion.steps.flatMap((step) => (step.do === "move" ? [step.group] : []))));
  const loopOf = (id: string) => loops.find(({ driver, followers }) => driver === id || followers.includes(id));
  /** Whether a slide or turn has a place of its own where the cycle starts: of a pinned loop only the one the steps move does, and the pin moves the others. */
  const startsItself = (id: string) => { const loop = loopOf(id); return !loop || loop.driver === id; };
  return { motion, before, list, up, older, newer, things, movers, moving, mount, ridesOn, owner, listed, own, drawnAs, box, loopOf, startsItself };
}

/** The facts, and what became of every part. */
type Matched = Facts & Settled & { find: (old: string) => string | null; fates: Map<string, Fate>; fatesAt: (parts: readonly string[]) => Fate[]; machineWent: Move };
function matched(facts: Facts, settled: Settled): Matched {
  const find = newPaths(settled.match);
  const fates = fatesOf(settled.match, find, facts.older, facts.newer);
  return { ...facts, ...settled, find, fates, fatesAt: (parts) => parts.map((part) => fates.get(part)!), machineWent: wentWhole(settled.match, [...fates.values()]) };
}

/** So much of a machine must turn as one for the whole machine to have turned: a designer who saves a file another way up can move a few parts too. */
const WHOLE = 0.9;
/** Where the whole machine went: its shift, or a turn when nearly every part that is still the same made that one, as in a file saved another way up. */
function wentWhole({ shift: by }: PartsMatch, fates: Fate[]): Move {
  const same = fates.filter(({ now, pair }) => now && !pair?.reshaped);
  // Of a machine that turned, only what stands on the line it turned about is where it was.
  const way = same.filter(({ pair }) => pair?.moved).length * 2 > same.length ? wayOfMost(same) : undefined;
  return way && same.filter((fate) => follows(fate, way)).length >= WHOLE * same.length ? way : shift(by);
}

/** Adds a question and gives its answer: the person's, or the suggested one while there is none that `fits`. */
type Ask = <Q extends UpdateQuestion>(question: Q, fits: (answer: UpdateAnswers[string]) => boolean) => Q["suggested"];
/** Asks, and keeps every question and the ids of those that are still open. */
type Questioner = { ask: Ask; questions: UpdateQuestion[]; open: Set<string> };
function questioner(answers: UpdateAnswers): Questioner {
  const questions: UpdateQuestion[] = [];
  const open = new Set<string>();
  const ask: Ask = (question, fits) => {
    questions.push(question);
    const answer = answers[question.id];
    if (answer !== undefined && fits(answer)) return answer as (typeof question)["suggested"];
    open.add(question.id);
    return question.suggested;
  };
  return { ask, questions, open };
}
/** Whether `answer` has one of the `known` paths or null for each of `count` old parts, and no path twice. */
const isPairing = (answer: unknown, count: number, known: (path: string) => boolean) =>
  Array.isArray(answer) && answer.length === count && answer.every((path, at) => path === null || (known(path) && answer.indexOf(path) === at));

/** The match with nothing unsure in it, and what could be either of a few and nobody said which. */
type Settled = { match: PartsMatch; doubtful: PartsMatch["unsure"] };
/**
 * Asks which part is which where the match can't say, and matches again with the answers, so the parts in
 * two sub-assemblies go with them. It makes no difference among the parts of one thing.
 */
function settleUnsure({ older, owner }: Facts, { match: found, before, after: list }: Revisions, { ask, open }: Questioner): Settled {
  const said: [string, string | null][] = [];
  const doubtful: PartsMatch["unsure"] = [];
  let match = found;
  while (match.unsure.length > 0) {
    const { unsure } = match;
    // What is inside two sub-assemblies that are unsure themselves may be sure once those are.
    const inside = (path: string) => unsure.some(({ old }) => old.some((other) => path.startsWith(`${other}/`)));
    for (const { old, new: now } of unsure.filter((group) => !group.old.some(inside))) {
      const owners = [...new Set(old.flatMap(older.under).map((part) => owner.get(part)))];
      const inOrder = old.map((_, at) => now[at] ?? null);
      const id = `which:${old[0]}`;
      const about = owners.filter((one) => one !== undefined);
      const chosen = owners.length < 2 ? inOrder : ask({ id, things: about, asks: "which", old, new: now, suggested: inOrder }, (answer) => isPairing(answer, old.length, (path) => now.includes(path)));
      if (owners.length < 2 || open.has(id)) doubtful.push({ old, new: now });
      for (const [at, path] of old.entries()) said.push([path, chosen[at] ?? null]);
    }
    match = matchParts(before, list, said);
  }
  return { match, doubtful };
}

/** What lost all its parts stays, with its old paths, until someone says what it is now. Gives the new paths they said, by id. */
function askLost({ things, listed, drawnAs, newer, fatesAt }: Matched, { ask, questions }: Questioner): Map<string, string[]> {
  const given = new Map<string, string[]>();
  // Which part is which was asked already, and "none" is an answer.
  const asked = new Set(questions.flatMap((question) => question.things));
  const lost = [...things.keys()].filter((id) => !asked.has(id) && listed.get(id)!.size > 0 && fatesAt([...listed.get(id)!]).every(({ now }) => !now));
  for (const ids of Map.groupBy(lost, drawnAs).values()) {
    const old = ids.flatMap((id) => things.get(id)!.parts);
    const chosen = ask({ id: `which:${ids[0]}`, things: ids, asks: "which", old, new: [], suggested: old.map(() => null) }, (answer) => isPairing(answer, old.length, (path) => newer.under(path).length > 0));
    let from = 0;
    for (const id of ids) given.set(id, chosen.slice(from, (from += things.get(id)!.parts.length)).filter((path) => path !== null));
  }
  return given;
}

type Told = Pick<Story, "frame" | "drawn">;
/** Where the drawing of each thing went, and of what holds it, and the way it goes now. */
type Drawings = ReturnType<typeof drawingsOf>;
/** Works out where the drawing of each thing went by the likeliest story of its unit (see `storiesOf`), and asks which way it goes now when those differ in that, or no part shows it. */
function drawingsOf({ machineWent, things, movers, mount, own, owner, older, list, before, box, up, fatesAt }: Matched, ask: Ask) {
  const seen = fitting(before, list);
  /** What a slide or turn is mounted on, or the fixed parts nearest to it in the tree, and whether those are a sub-assembly and not the whole machine. */
  const near = memo((id): { fixed: readonly string[]; whole: boolean } => {
    const mine = own(id);
    const on = mount(id);
    if (on) return { fixed: own(on), whole: false };
    for (let holder = holderOf(mine[0] ?? ""); holder !== undefined; holder = holderOf(holder)) {
      const fixed = mine.every((part) => part.startsWith(`${holder}/`)) ? older.under(holder).filter((part) => !owner.has(part)) : [];
      if (fixed.length > 0) return { fixed, whole: holder.includes("/") };
    }
    return { fixed: [], whole: false };
  });
  /** Those of `near` that touch the parts of `id` after `moves`, all of them. */
  const touching = (id: string, moves: readonly Move[]) => {
    const places = moves.map((move) => ({ whole: { box: boxAfter(move, box(id)) }, each: own(id).map((part) => ({ box: boxAfter(move, older.part.get(part)!.box) })) }));
    return near(id).fixed.filter((path) => { const part = older.part.get(path)!; return places.every(({ whole, each }) => touch(part, whole) && each.some((mine) => touch(part, mine))); });
  };
  /** The fixed parts right beside a slide or turn as it is drawn, such as its cylinder and its rails. */
  const beside = memo((id): readonly string[] => (movers.has(id) ? touching(id, [STILL]) : []));
  /** The parts that hold a slide or turn: what it still touches all along its travel. What only rides on it, it leaves. */
  const holding = (id: string): readonly string[] => {
    const mover = movers.get(id);
    if (!mover) return [];
    const guides = touching(id, [0, 0.5, 1].map((share) => jointMove(mover, share * mover.travel)));
    return guides.length > 0 ? guides : near(id).fixed;
  };
  const ways = new Map<string, Mover["axis"]>();
  /** What became of a thing: the likeliest story first, and then those that are as likely and have it go the same way. */
  const told: (id: string) => readonly [Told, ...Told[]] = memo((id) => {
    const [thing, on] = [things.get(id)!, mount(id)];
    const held = on ? drawn(on) : machineWent;
    const here = (parts: readonly string[]) => fatesAt(parts).filter(({ now }) => now);
    const mine = here(own(id));
    if (mine.length === 0) return [{ frame: held, drawn: held }];
    const holds = holding(id);
    // Of a carried thing only the place counts, which its own parts say.
    const beyond = isCarried(thing) ? [] : here(near(id).fixed.filter((part) => !holds.includes(part)));
    const stories = storiesOf({ thing, own: mine, around: here(holds), beyond, whole: near(id).whole, held, box: box(id), up }, seen);
    const [best] = stories;
    if (!best) return [{ frame: held, drawn: held }];
    const was = "surface" in thing ? thing.direction : thing.kind !== "carried" && thing.axis;
    if (!was || !best.axis) return [best];
    const isSame = (a: Mover["axis"], b: Mover["axis"]) => length(minus(a, b)) < 1e-5;
    const alike = (one: Story): [Story, ...Story[]] => [one, ...stories.filter((other) => other !== one && other.cost === one.cost && isSame(other.axis!, one.axis!))];
    // The ways of all the stories that cost as little.
    const [first, ...others] = stories.flatMap(({ cost, axis }) => (cost === best.cost ? [axis!] : [])).filter((axis, at, all) => all.findIndex((other) => isSame(other, axis)) === at) as [Mover["axis"], ...Mover["axis"][]];
    if (others.length === 0 && (!best.unseen || isSame(first, was))) return alike(best);
    const more = others.filter((axis) => !isSame(axis, was));
    const said = ask({ id: `way:${id}`, things: [id], asks: "way", from: was, suggested: first, ...(more.length > 0 && { others: more }) }, (answer) => Array.isArray(answer) && answer.length === 3 && answer.every((value) => typeof value === "number" && Number.isFinite(value)) && answer.some((value) => value !== 0));
    ways.set(id, said);
    return alike(stories.find(({ axis }) => isSame(axis!, said)) ?? best);
  });
  const drawn = (id: string) => told(id)[0].drawn;
  for (const id of things.keys()) told(id);
  /** The way a slide, a turn or a belt goes now. */
  const wayNow = (id: string, thing: { kind?: string; axis: Point }): Mover["axis"] => ways.get(id) ?? axisAfter(thing, drawn(id));
  return { ways, beside, told, drawn, wayNow };
}

/** The new part in the place of each old one that is gone, by its path. It is `sure` with the name of the old one, but for the numbers, and right where that stood. */
type StandIns = ReadonlyMap<string, { path: string; sure: boolean }>;
/**
 * Finds the new part that stands for each old one that is gone, at every slide and turn: a cylinder that is
 * much bigger now has another shape, so the match says one is gone and one is new. It has the same name but
 * for its numbers, or stands where the old one stood.
 */
function standInsOf({ before, list, older, newer, movers, own, match, find, fates }: Matched, { beside, drawn }: Drawings, given: ReadonlyMap<string, readonly string[]>): StandIns {
  const found = new Map<string, { path: string; sure: boolean }>();
  const taken = new Set<string>();
  const isScrew = (part: Part, { shapes }: PartList) => shapes[part.shape]!.fastener === "sure";
  for (const id of movers.keys()) {
    // What lost all its parts waits until someone says what it is now.
    const said = given.get(id)?.flatMap(newer.under);
    if (said?.length === 0) continue;
    const all = [...own(id), ...beside(id)];
    const near = [...all.flatMap((path) => fates.get(path)!.now ?? []), ...(said ?? []).map((path) => newer.part.get(path)!)];
    for (const path of all) {
      const old = older.part.get(path)!;
      if (fates.get(path)!.now || found.has(path) || isScrew(old, before)) continue;
      const place = boxAfter(drawn(id), old.box);
      const free = [...new Set([...match.added.parts, ...(said ?? [])])].map((path) => newer.part.get(path)!).filter((part) => !taken.has(part.path) && !isScrew(part, list));
      const heirs = heirsOf({ path, box: place }, free, { older, newer, find }, (part) => touch({ box: place }, part) || near.some((other) => other !== part && touch(other, part)));
      const apart = ({ one }: (typeof heirs)[number]) => length(minus(boxMiddle(one.box), boxMiddle(place)));
      const [best] = heirs.sort((a, b) => Number(b.alike) - Number(a.alike) || apart(a) - apart(b));
      if (!best) continue;
      taken.add(best.one.path);
      found.set(path, { path: best.one.path, sure: best.alike && best.instead });
    }
  }
  return found;
}

/** The slides and turns as they are now, and the steps. */
type Cycle = { kept: Map<string, Mover>; steps: MotionStep[] };

/** Asks how far each slide and turn travels now: a new size of it, or of a part right beside it, may mean another stroke. */
function askTravel({ motion, before, list, older, newer, movers, own, fates, startsItself }: Matched, { beside }: Drawings, standIns: StandIns, ask: Ask): Cycle {
  const kept = new Map(movers);
  let steps = motion.steps;
  const resized = (id: string) =>
    [...own(id), ...beside(id)].flatMap((part) => {
      const { old, now = newer.part.get(standIns.get(part)?.path ?? ""), pair } = fates.get(part)!;
      if (!now || (pair && !pair.reshaped) || (!pair && !standIns.has(part)) || list.shapes[now.shape]!.fastener === "sure") return [];
      const [was, is] = [before.shapes[old.shape]!, list.shapes[now.shape]!].map(({ box: [low, high] }) => tidy(minus(high, low)));
      const other = !pair || pair.reshaped!.off > ALIKE || was!.some((side, axis) => Math.abs(side - is![axis]!) >= SAME_SIZE);
      return other ? [{ old: part, new: now.path, was: was!, is: is! }] : [];
    });
  const grown = [...movers.values()].flatMap((group) => {
    const parts = turnsRound(group) ? [] : resized(group.id);
    const change = [...new Set(parts.map((part) => `${older.part.get(part.old)!.shape}>${newer.part.get(part.new)!.shape}`))].sort();
    return parts.length > 0 ? [{ id: group.id, travel: group.travel, parts, like: `${group.kind} ${group.travel} ${change}` }] : [];
  });
  for (const alike of Map.groupBy(grown, ({ like }) => like).values()) {
    const { id, travel } = alike[0]!;
    const parts = [...new Map(alike.flatMap((one) => one.parts).map((part) => [part.old, part])).values()];
    const hint = parts.map((part) => strokeNamed(part.old, part.new, travel)).find((stroke) => stroke !== undefined);
    const question = { id: `travel:${id}`, things: alike.map((one) => one.id), asks: "travel" as const, travel, parts, ...(hint && { named: hint }), suggested: travel };
    const now = ask(question, (answer) => typeof answer === "number" && Number.isFinite(answer) && answer > 0);
    if (now === travel) continue;
    // What went to its end goes to its new end, and nothing goes past it.
    const end = travel - Math.min(NEAR, travel / 2);
    const place = (at: number) => (at >= end ? now : Math.min(at, now));
    for (const one of alike) {
      const group = kept.get(one.id)!;
      const starts = place(startOfCycle(group));
      const modelledAt = Math.min(group.modelledAt, now);
      const startsAt = startsItself(one.id) && (group.startsAt !== undefined || starts !== modelledAt) ? { startsAt: starts } : {};
      kept.set(one.id, { ...group, travel: now, modelledAt, ...startsAt, ...(group.carries && { carries: { ...group.carries, from: place(group.carries.from) } }) });
      steps = steps.map((step) => (step.do === "move" && step.group === one.id ? editStep(step, { ...step, to: place(step.to) }) : step));
    }
  }
  return { kept, steps };
}

/**
 * Asks where each slide and turn is drawn that went along its own travel while what holds it stayed. `stays`
 * says of those whose motion stayed too where that went, and `elsewhere` are all of them.
 */
function askPlace({ movers, drawnAs, box, loopOf, startsItself }: Matched, { ways, told }: Drawings, { kept, steps }: Cycle, ask: Ask): Cycle & { stays: Map<string, Move>; elsewhere: Set<string> } {
  const [stays, elsewhere] = [new Map<string, Move>(), new Set<string>()];
  const now = new Map(kept);
  /** Keeps the motion where it was. Only the drawing went along the travel: what else it did, the motion does too. */
  const stay = (id: string, { drawn, by, to }: { drawn: Move; by: number; to: number }) => {
    const group = kept.get(id)!;
    stays.set(id, after(drawn, undo(jointMove({ ...movers.get(id)!, modelledAt: 0 }, by))));
    now.set(id, { ...group, modelledAt: to, ...(startsItself(id) && to !== group.modelledAt && { startsAt: startOfCycle(group) }) });
  };
  const places = [...kept.values()].flatMap((group) => {
    const { id, travel } = group;
    if (group.kind === "turn" && group.drivenBy) return [];
    // From where it was drawn, also when its travel is shorter now.
    const from = movers.get(id)!.modelledAt;
    const stands = told(id).flatMap(({ frame, drawn }) => {
      const went = alongTravel(movers.get(id)!, after(undo(frame), drawn), box(id));
      return went ? [{ drawn, by: went.by, to: placeOn(group, from + went.by, went.mm) }] : [];
    });
    const [first] = stands;
    // Off its travel its motion can only have moved along, which whoever says the way it goes sees too.
    if (!first || (ways.has(id) && (first.to < 0 || first.to > travel))) return [];
    const { to } = first;
    return [{ id, stands, place: { thing: id, travel, from, to }, like: loopOf(id)?.pin ?? `${drawnAs(id)} ${travel} ${from} ${to}` }];
  });
  for (const alike of Map.groupBy(places, ({ like }) => like).values()) {
    const asked = alike.map(({ place }) => place);
    const within = asked.every(({ travel, to }) => to >= 0 && to <= travel);
    const suggested = within ? ("same" as const) : ("moved" as const);
    // Drawn where its shorter travel puts it anyway, both answers are one.
    const sure = asked.every(({ thing, to }) => to === kept.get(thing)!.modelledAt);
    if (!sure) for (const { id } of alike) elsewhere.add(id);
    /** The other places all of them may stand at. */
    const others = [...new Set(alike[0]!.stands.map(({ to }) => to))].filter((to) => to >= 0 && asked.every((place) => to <= place.travel && to !== place.to) && alike.every(({ stands }) => stands.some((stand) => stand.to === to)));
    const said = sure ? "same" : (ask({ id: `place:${asked[0]!.thing}`, things: asked.map(({ thing }) => thing), asks: "place", places: asked, ...(others.length > 0 && { others }), suggested }, (answer) => answer === "moved" || (answer === "same" && within) || others.some((other) => other === answer)) as string | number);
    if (said === "moved") continue;
    for (const { id, stands } of alike) stay(id, stands.find(({ to }) => to === said) ?? stands[0]!);
  }
  return { kept: now, steps, stays, elsewhere };
}

/** What moves each new part, by its path, and the parts someone was asked about. */
type Owners = { ownerNow: Map<string, string>; joined: Set<string> };
/** Finds what moves each new part: what moved the old one, and for one that is new in or on something that moves, it asks. */
function askJoins({ match, find, fates, owner, moving, movers, newer }: Matched, given: ReadonlyMap<string, string[]>, standIns: StandIns, ask: Ask): Owners {
  const ownerNow = new Map([...owner].flatMap(([part, id]) => { const now = fates.get(part)!.now; return now ? [[now.path, id] as const] : []; }));
  for (const [id, paths] of given) if (paths.length > 0 && moving.some((thing) => thing.id === id)) for (const part of paths.flatMap(newer.under)) ownerNow.set(part, id);
  for (const [old, { path, sure }] of standIns) if (sure && owner.has(old)) ownerNow.set(path, owner.get(old)!);
  const regrouped = [...fates.values()].flatMap(({ old, now, pair }) => (now && pair?.regrouped && !owner.has(old.path) ? [now.path] : []));
  /** What moved the part a new one stands for: nothing, for a fixed one. */
  const standsFor = new Map([...standIns].map(([old, now]) => [now.path, owner.get(old)]));
  const isFixed = (part: string) => standsFor.has(part) && standsFor.get(part) === undefined;
  const newcomers = new Set([...match.added.parts, ...regrouped].filter((part) => !ownerNow.has(part) && !isFixed(part)));
  const names = new Map(moving.flatMap(({ id, parts }) => parts.flatMap((path) => { const now = find(path); return now ? [[now, id] as const] : []; })));
  const ownersIn = memo((path) => newer.under(path).flatMap((part) => (newcomers.has(part) ? [] : [ownerNow.get(part)])));
  /** What moves the sub-assembly a new part is in: the thing that lists it, or one that moves everything else in it. */
  const movesAround = memo((part): string | undefined => {
    if (standsFor.has(part)) return standsFor.get(part);
    for (let path: string | undefined = part; path !== undefined; path = holderOf(path)) if (names.has(path)) return names.get(path);
    let holder = holderOf(part);
    while (holder !== undefined && ownersIn(holder).length === 0) holder = holderOf(holder);
    // That everything in the whole machine moves says nothing about one part.
    if (!holder?.includes("/") || ownersIn(holder).includes(undefined)) return undefined;
    return touchedBy([part]).find((id) => id !== undefined) ?? ownersIn(holder)[0];
  });
  /** What moves the parts that `parts` touch: undefined for a fixed one. */
  const touchedBy = (parts: readonly string[]) => {
    const near = [...newer.part.values()].filter((other) => !newcomers.has(other.path) && parts.some((part) => touch(newer.part.get(part)!, other)));
    return [...new Set(near.map(({ path }) => ownerNow.get(path)))];
  };
  const joined = new Set<string>();
  for (const [around, parts] of Map.groupBy(newcomers, movesAround)) {
    for (const cluster of grouped(parts.map((part) => newer.part.get(part)!), touch).map((group) => group.map(({ path }) => path))) {
      const touched = around === undefined && cluster.every((part) => match.added.parts.includes(part)) ? touchedBy(cluster) : [];
      const mover = around ?? (touched.length === 1 && movers.has(touched[0] ?? "") ? touched[0] : undefined);
      if (mover === undefined) continue;
      const called = named(cluster, newer);
      const chosen = ask({ id: `joins:${called[0]}`, things: [mover], asks: "joins", parts: called, suggested: mover }, (answer) => answer === null || moving.some(({ id }) => id === answer));
      for (const part of cluster) {
        joined.add(part);
        if (chosen !== null) ownerNow.set(part, chosen);
      }
    }
  }
  return { ownerNow, joined };
}

/** The new names of a thing's parts: a sub-assembly it named still stands for its parts, while all of them go with it. */
function partsNow({ older, newer, find, listed, moving, ridesOn, fatesAt }: Matched, given: ReadonlyMap<string, string[]>, ownerNow: Owners["ownerNow"], { id, parts }: Belt | Group): string[] {
  const mine = new Map([...fatesAt([...listed.get(id)!]).flatMap(({ now }) => now?.path ?? []), ...[...ownerNow].flatMap(([part, by]) => (by === id ? [part] : []))].map((part) => [part, true]));
  const stands = !moving.some((thing) => thing.id === id);
  const goes = (part: string) => stands || mine.has(part) || (ownerNow.has(part) && ridesOn(ownerNow.get(part)!, id));
  const paths = given.get(id) ?? parts.flatMap((path) => {
    const is = find(path);
    // A path with no solid shape in either list, such as a sketch, stays.
    return is !== null && newer.under(is).length > 0 === older.under(path).length > 0 ? [is] : [];
  });
  const names = [...namesFor(newer, paths.map((path) => [path, true] as const), mine, { other: (part) => !goes(part), inside: { get: (part) => goes(part) || undefined } }).keys()];
  return names.length > 0 ? names : parts.map((path) => nobodys(path, newer));
}

/** `path`, or a path like it that names nothing in the newer revision: what lost its parts must not move a stranger that has their name now. */
function nobodys(path: string, newer: PartIndex): string {
  return newer.under(path).length === 0 ? path : nobodys(`${path}/${path.slice(path.lastIndexOf("/") + 1)}`, newer);
}

/**
 * Puts a motion on the parts of a newer revision. What moves keeps its id, its steps and its numbers;
 * its parts get their new names, and its axes, pivots, pins and belt tops go where its parts went. Only
 * what no list of parts can tell becomes a question, and has the suggested answer until there is one.
 * Several cycles share what moves, so a question about that is asked once and its answer counts in all of
 * them. Where a slide or turn must stop is asked for each cycle by itself: each has its own steps.
 */
export function keepMotion(revisions: Revisions, saved: SavedMotion, answers: UpdateAnswers): KeptMotion {
  const cycles = cyclesOf(saved).map(({ id }) => ({ id, was: cycleOf(saved, id)! }));
  // What moves with the steps of every cycle: an answer about what moves changes the steps of them all.
  const motion: MotionFile = { ...cycles[0]!.was, steps: cycles.flatMap(({ was }) => was.steps) };
  const asking = questioner(answers);
  const { ask, questions, open } = asking;
  const facts = factsOf(revisions, motion);
  const known = matched(facts, settleUnsure(facts, revisions, asking));
  const { match, find, fates, fatesAt, machineWent, older, newer, things, movers, mount, ridesOn, owner, listed, box } = known;
  const given = askLost(known, asking);
  const drawings = drawingsOf(known, ask);
  const { drawn, wayNow } = drawings;
  const standIns = standInsOf(known, drawings, given);
  const { kept, steps, stays, elsewhere } = askPlace(known, drawings, askTravel(known, drawings, standIns, ask), ask);
  const { ownerNow, joined } = askJoins(known, given, standIns, ask);

  /** Where a thing's motion went in the machine: with its drawing, but for one that is only drawn at another place of it. */
  const world: (id: string) => Move = memo((id) => {
    const on = mount(id);
    const went = stays.get(id) ?? drawn(id);
    return on ? after(world(on), after(undo(drawn(on)), went)) : went;
  });
  /** Where the parts at or inside an old path went, but for how far a thing that moves is only drawn elsewhere. */
  const placeWent = memo((path) => wayOfMost(fatesAt(older.under(path)).map((fate) => { const id = owner.get(fate.old.path); return id === undefined ? fate : { ...fate, went: world(id) }; })));
  /** The same of what stands around a part that is gone. */
  const aroundWent = (path: string): Move => { const holder = holderOf(path); return holder === undefined ? machineWent : (wayOfMost(fatesAt(older.under(holder))) ?? aroundWent(holder)); };
  const say = sayer({ ...known, added: match.added.parts, placeWent: aroundWent });

  const height = heightOf(revisions.up);
  // A whole machine that turned can have another way up.
  const [, y, z] = turned(machineWent, UPWARD[revisions.up]);
  const up = y > UPRIGHT ? "y" : z > UPRIGHT ? "z" : revisions.up;
  const belts = motion.belts.map((belt): Belt => {
    const top = boxMiddle(box(belt.id)).map((value, axis) => (axis === height ? belt.surface : value)) as unknown as Point;
    return { ...belt, parts: partsNow(known, given, ownerNow, belt), direction: wayNow(belt.id, { axis: belt.direction }), surface: pointAfter(drawn(belt.id), top)[heightOf(up)] };
  });
  const groups = motion.groups.map((group): Group => {
    const parts = partsNow(known, given, ownerNow, group);
    if (group.kind === "carried") return { ...group, parts };
    const [now, went] = [kept.get(group.id)!, drawn(group.id)];
    const pinnedTo = now.pinnedTo && { pinnedTo: { ...now.pinnedTo, at: pointAfter(went, now.pinnedTo.at) } };
    const axis = wayNow(group.id, now);
    return now.kind === "turn" ? { ...now, parts, axis, origin: pointAfter(went, now.origin), ...pinnedTo } : { ...now, parts, axis, ...pinnedTo };
  });
  /** A station goes with the belt or mover the steps hold things on there, else with the belt under it, with the carried thing drawn at it, or with the fixed part right under it, such as a nest. */
  const stationWent = ({ name, at }: Station): Move => {
    const holder = motion.steps.flatMap((step) => (step.do === "run" && step.to === name ? [step.belt] : step.do === "pass" && step.at === name && !isCarried(things.get(step.to)) ? [step.to] : [])).find((id) => things.has(id));
    // A station of a mounted belt is a place on the belt as drawn.
    if (holder) return movers.has(holder) ? world(holder) : drawn(holder);
    const isOver = ([low, high]: DrawnBox) => at.every((value, axis) => axis === height || (value >= low[axis]! && value <= high[axis]!));
    const under = motion.belts.find(({ id }) => isOver(box(id)));
    const standing = motion.groups.find((group) => isCarried(group) && length(minus(boxMiddle(boxOf([...listed.get(group.id)!].map((part) => older.part.get(part)!))) as Station["at"], at)) <= AT_STATION);
    const thing = under ?? standing;
    if (thing) return drawn(thing.id);
    const fixed = [...older.part.values()].filter((part) => !owner.has(part.path) && part.box[0][height]! < at[height] && isOver(part.box));
    const nest = fixed.reduce<Part | undefined>((top, part) => (top && top.box[0][height]! >= part.box[0][height]! ? top : part), undefined);
    return nest && fates.get(nest.path)!.now ? fates.get(nest.path)!.went : machineWent;
  };
  const stations = motion.stations.map((station) => ({ ...station, at: pointAfter(stationWent(station), station.at) }));

  const seen = (step: MotionStep): MotionStep => {
    if (!step.seeThrough) return step;
    const { seeThrough, ...rest } = step;
    const parts = [...say(new Map(seeThrough.parts.map((path) => [path, true]))).keys()];
    return { ...rest, ...(parts.length > 0 && { seeThrough: { ...seeThrough, parts } }) };
  };
  let first = 0;
  const reached = cycles.map(({ id: cycle, was }) => {
    const now: MotionFile = { ...was, belts, groups, stations, steps: steps.slice(first, (first += was.steps.length)).map(seen) };
    const asked = new Set<string>();
    // Two cycles can have a step of the same id, such as a copy of a cycle, and each is asked about.
    const askOf: Parameters<typeof askReach>[1] = (question, fits) => {
      const id = cycle === FIRST_CYCLE ? question.id : `${question.id}@${cycle}`;
      asked.add(id);
      return ask({ ...question, id }, fits);
    };
    const reach = { was: { motion: was, list: revisions.before }, now: { motion: now, list: revisions.after }, went: (id: string) => (given.has(id) ? undefined : things.has(id) ? drawn(id) : machineWent), isElsewhere: (id: string) => [...stays.keys()].some((thing) => thing === id || ridesOn(id, thing)) };
    return { cycle, now: { ...now, steps: askReach(reach, askOf) }, asked };
  });
  const isOfAnother = (asked: ReadonlySet<string>, { id }: UpdateQuestion) => !asked.has(id) && reached.some((other) => other.asked.has(id));

  // The questions about where one stops come as the cycle goes: the second may be about what the first left.
  const stepsOf = ({ asks, things: about }: UpdateQuestion) => asks === "reach" ? 0 : motion.steps.filter((step) => step.do === "move" && about.includes(step.group)).length;
  questions.sort((a, b) => weight(a) - weight(b) || stepsOf(b) - stepsOf(a));
  // What an update before this one left to check is still to check, unless this one asks it anew.
  const stillOpen = (toCheck: readonly UpdateQuestion[] = []) => toCheck.flatMap((question) => (questions.some(({ id }) => id === question.id) || !question.things.every((id) => things.has(id)) ? [] : inNewer(question, { find, things, drawn })));
  const carried = reached.reduce((file, { cycle, now: { toCheck: before, ...now }, asked }) => {
    const toCheck = [...questions.filter((question) => open.has(question.id) && !isOfAnother(asked, question)), ...stillOpen(before)];
    return putCycle(file, cycle, { ...now, ...(toCheck.length > 0 && { toCheck }) });
  }, saved);

  return {
    motion: carried,
    questions,
    match,
    find,
    say,
    machineWent,
    up,
    older,
    newer,
    fates,
    asked: new Set([...joined, ...questions.flatMap((question) => (question.asks === "which" ? [...question.old.flatMap(older.under), ...question.new.flatMap(newer.under)] : question.asks === "travel" ? question.parts.flatMap(({ old }) => [old, ...(standIns.has(old) ? [standIns.get(old)!.path] : [])]) : []))]),
    drawnElsewhere: new Set([...owner].flatMap(([part, id]) => ([...elsewhere].some((thing) => thing === id || ridesOn(id, thing)) ? [part] : []))),
    wentWith(shows) {
      const moves = shows.map((shown) => (things.has(shown) ? world(shown) : (placeWent(shown) ?? machineWent)));
      const [first] = moves;
      return first && moves.every((move) => agree(move, first, [[0, 0, 0], [1000, 0, 0], [0, 1000, 0]])) ? first : machineWent;
    },
  };
}

const isCarried = (thing: Belt | Group | undefined) => thing !== undefined && "kind" in thing && thing.kind === "carried";

/** An open question of an update before, with the names its parts have now and its ways turned as its thing did, or none when it was about parts that are gone. */
function inNewer(question: UpdateQuestion, { find, things, drawn }: Pick<Matched, "find" | "things"> & Pick<Drawings, "drawn">): UpdateQuestion[] {
  const [id] = question.things as [string];
  if (question.asks === "way") {
    const after = (axis: Point) => axisAfter({ ...things.get(id)!, axis }, drawn(id));
    return [{ ...question, from: after(question.from), suggested: after(question.suggested), ...(question.others && { others: question.others.map(after) }) }];
  }
  if (question.asks === "reach") return [{ ...question, off: wayAfter(drawn(id), question.off) }];
  const now = (paths: readonly string[]) => [...new Set(paths.flatMap((path) => find(path) ?? []))];
  if (question.asks === "which") return [{ ...question, new: now(question.new), suggested: question.suggested.map((path) => path && find(path)) }];
  if (question.asks === "joins") return now(question.parts).length > 0 ? [{ ...question, parts: now(question.parts) }] : [];
  if (question.asks !== "travel") return [question];
  const parts = question.parts.flatMap((part) => { const is = find(part.new); return is ? [{ ...part, new: is }] : []; });
  return parts.length > 0 ? [{ ...question, parts }] : [];
}

/** The place of the height in a point, for a machine that stands with `up` up. */
const heightOf = (up: Up) => (up === "z" ? 2 : 1);
export const UPWARD: Record<Up, Point> = { y: [0, 1, 0], z: [0, 0, 1] };
/** A way whose share along an axis is more than this points along it. */
const UPRIGHT = 0.999;

/** What matters most comes first: what has no parts, which way it goes, what can't stand where it is drawn, how far it goes, where it stands, where it takes things, and what is new on it. */
const ORDER = ["which", "way", "moved", "travel", "place", "reach", "joins"];
const weight = (question: UpdateQuestion) => ORDER.indexOf(question.asks === "place" && question.suggested === "moved" ? "moved" : question.asks);

/** The number a new name has where the old one had the travel, such as 100 in "Cylinder 32-100" for "Cylinder 32-50" and a travel of 50. */
function strokeNamed(old: string, now: string, travel: number): number | undefined {
  const [was, is] = [old, now].map((path) => path.slice(path.lastIndexOf("/") + 1).match(/\d+(?:[.,]\d+)?/g)?.map((number) => Number(number.replace(",", "."))) ?? []) as [number[], number[]];
  const at = was.length === is.length ? was.findIndex((number, index) => number === travel && is[index] !== travel) : -1;
  return is[at] || undefined;
}
