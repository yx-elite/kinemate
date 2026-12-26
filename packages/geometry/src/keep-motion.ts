import { type Belt, boxMiddle, editStep, type Group, type MotionFile, type MotionStep, newPaths, type PartsMatch, pinLoops, startOfCycle, type Station, turnsRound, type Up, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { after, type Move, type Point, shift, undo } from "@kinemate/schema/moves";
import { agree, alongTravel, boxOf, type Fate, fatesOf, grouped, holderOf, indexParts, type Mover, named, NEAR, type PartIndex, pointAfter, touch, wayAfter, wayOfMost } from "./part-fates.ts";
import { length, minus, tidy } from "./part-pose.ts";
import { ALIKE, type PartList } from "./part-tree.ts";

/** Two part lists and what `matchParts` says of them. `up` is the way both stand. */
export type Revisions = { match: PartsMatch; before: PartList; after: PartList; up: Up };

/** The motion on the parts of the newer revision, and what the rest of the work needs to follow it. */
export type KeptMotion = {
  motion: MotionFile;
  questions: UpdateQuestion[];
  /** The match, with an answer for what it was unsure of. */
  match: PartsMatch;
  older: PartIndex;
  newer: PartIndex;
  fates: Map<string, Fate>;
  /** The old and the new parts the questions are about. Of those in `drawnElsewhere`, only that they moved. */
  asked: Set<string>;
  drawnElsewhere: Set<string>;
  /** Where the place in the machine went that `shows` is about: ids of things that move, or old paths. With the whole machine for none, or when they went different ways. */
  wentWith: (shows: readonly string[]) => Move;
};

/** A side of a box that changed by less than this, in mm, is as long as before. */
const SAME_SIZE = 0.1;
/** A carried thing whose middle is this near a station, in mm, stands at it. */
const AT_STATION = 20;

/** `work` for each id, worked out once. */
function memo<T>(work: (id: string) => T): (id: string) => T {
  const known = new Map<string, T>();
  return (id) => {
    if (!known.has(id)) known.set(id, work(id));
    return known.get(id)!;
  };
}

/**
 * Puts a motion on the parts of a newer revision. What moves keeps its id, its steps and its numbers;
 * its parts get their new names, and its axes, pivots, pins and belt tops go where its parts went. Only
 * what no list of parts can tell becomes a question, and has the suggested answer until there is one.
 */
export function keepMotion({ match: found, before, after: list, up }: Revisions, motion: MotionFile, answers: UpdateAnswers): KeptMotion {
  const [older, newer] = [indexParts(before), indexParts(list)];
  const things = new Map<string, Belt | Group>([...motion.belts, ...motion.groups].map((thing) => [thing.id, thing]));
  const movers = new Map(motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const])));
  /** What moves, in the order the 3D view moves it: of two that list a part, the last one moves it. */
  const moving = [...motion.belts.filter((belt) => belt.on), ...movers.values(), ...motion.groups.filter((group) => group.kind === "carried")];
  /** The slide or turn a belt, a slide or a turn is mounted on. */
  const mount = (id: string) => (movers.has(id) || "surface" in things.get(id)! ? things.get(id)!.on : undefined);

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

  const questions: UpdateQuestion[] = [];
  const open = new Set<string>();
  /** Adds a question and gives its answer: the person's, or the suggested one while there is none that `fits`. */
  const ask = <Q extends UpdateQuestion>(question: Q, fits: (answer: UpdateAnswers[string]) => boolean): Q["suggested"] => {
    questions.push(question);
    const answer = answers[question.id];
    if (answer !== undefined && fits(answer)) return answer as Q["suggested"];
    open.add(question.id);
    return question.suggested;
  };
  /** Whether `answer` has one of `paths` or null for each of `count` old parts, and no path twice. */
  const isPairing = (answer: UpdateAnswers[string], count: number, known: (path: string) => boolean) =>
    Array.isArray(answer) && answer.length === count && answer.every((path, at) => path === null || (known(path) && answer.indexOf(path) === at));

  // Which part is which, where the match can't say. It makes no difference among the parts of one thing.
  const match: PartsMatch = { ...structuredClone(found), unsure: [] };
  for (const { old, new: now } of found.unsure) {
    const owners = [...new Set(old.flatMap(older.under).map((part) => owner.get(part)))];
    const inOrder = old.map((_, at) => now[at] ?? null);
    const about = owners.filter((id) => id !== undefined);
    const chosen = owners.length < 2 ? inOrder : ask({ id: `which:${old[0]}`, things: about, asks: "which", old, new: now, suggested: inOrder }, (answer) => isPairing(answer, old.length, (path) => now.includes(path)));
    old.forEach((path, at) => {
      const [was, is] = [older.part.get(path), newer.part.get(chosen[at] ?? "")];
      const by = was && is ? tidy(minus(minus(is.center, was.center), match.shift)) : undefined;
      if (chosen[at]) (was ? match.parts : match.assemblies).push({ old: path, new: chosen[at], ...(by && length(by) > SAME_SIZE && { moved: { by, turned: false } }) });
      else (was ? match.removed.parts : match.removed.assemblies).push(path);
    });
    for (const path of now) if (!chosen.includes(path)) (newer.part.has(path) ? match.added.parts : match.added.assemblies).push(path);
  }
  const find = newPaths(match);
  /** The new paths of old ones, without those that are gone. */
  const fates = fatesOf(match, older, newer);
  const fatesAt = (parts: readonly string[]) => parts.map((part) => fates.get(part)!);

  // What lost all its parts stays, with its old paths, until someone says what it is now.
  const given = new Map<string, string[]>();
  const lost = [...things.keys()].filter((id) => fatesAt([...listed.get(id)!]).every(({ now }) => !now));
  for (const ids of Map.groupBy(lost, drawnAs).values()) {
    const old = ids.flatMap((id) => things.get(id)!.parts);
    const chosen = ask({ id: `which:${ids[0]}`, things: ids, asks: "which", old, new: [], suggested: old.map(() => null) }, (answer) => isPairing(answer, old.length, (path) => newer.under(path).length > 0));
    let from = 0;
    for (const id of ids) given.set(id, chosen.slice(from, (from += things.get(id)!.parts.length)).filter((path) => path !== null));
  }

  const machineWent = shift(match.shift);
  /** The fixed parts nearest to a slide or turn in the tree, or the parts of what it is mounted on; and of those the ones that touch it, such as its cylinder and its rails. */
  const holding = memo((id) => {
    const mine = own(id);
    const on = mount(id);
    let near = on ? own(on) : [];
    for (let holder = holderOf(mine[0] ?? ""); !on && holder !== undefined && near.length === 0; holder = holderOf(holder)) {
      const within = `${holder}/`;
      if (mine.every((part) => part.startsWith(within))) near = older.under(holder).filter((part) => !owner.has(part));
    }
    return { near, beside: near.filter((part) => mine.some((other) => touch(older.part.get(part)!, older.part.get(other)!))) };
  });
  /** Where the drawing of what holds a thing went, and of the thing itself. */
  const frame = memo((id): Move => {
    const on = mount(id);
    if (on) return drawn(on);
    if (!movers.has(id)) return machineWent;
    const { near, beside } = holding(id);
    return wayOfMost(fatesAt(beside.length > 0 ? beside : near)) ?? machineWent;
  });
  const drawn: (id: string) => Move = memo((id) => wayOfMost(fatesAt(own(id))) ?? frame(id));

  // How far it travels: a new size of it, or of a part right beside it, may mean another stroke.
  const kept = new Map(movers);
  let steps = motion.steps;
  const resized = (id: string) =>
    [...own(id), ...holding(id).beside].flatMap((part) => {
      const { old, now, pair } = fates.get(part)!;
      if (!now || !pair?.reshaped || list.shapes[now.shape]!.fastener === "sure") return [];
      const [was, is] = [before.shapes[old.shape]!, list.shapes[now.shape]!].map(({ box: [low, high] }) => tidy(minus(high, low)));
      const other = pair.reshaped.off > ALIKE || was!.some((side, axis) => Math.abs(side - is![axis]!) >= SAME_SIZE);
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
    const place = (at: number) => (at >= travel - NEAR ? now : Math.min(at, now));
    for (const one of alike) {
      const group = kept.get(one.id)!;
      const starts = place(startOfCycle(group));
      const modelledAt = Math.min(group.modelledAt, now);
      kept.set(one.id, { ...group, travel: now, modelledAt, ...((group.startsAt !== undefined || starts !== modelledAt) && { startsAt: starts }), ...(group.carries && { carries: { ...group.carries, from: Math.min(group.carries.from, now) } }) });
      steps = steps.map((step) => (step.do === "move" && step.group === one.id ? editStep(step, { ...step, to: place(step.to) }) : step));
    }
  }

  // Where it is drawn: what went along its own travel while what holds it stayed.
  const stays = new Set<string>();
  const { loops } = pinLoops(movers, new Set(motion.steps.flatMap((step) => (step.do === "move" ? [step.group] : []))));
  const elsewhere = [...kept.values()].flatMap((group) => {
    const by = group.kind === "turn" && group.drivenBy ? undefined : alongTravel(group, after(undo(frame(group.id)), drawn(group.id)), boxOf(own(group.id).map((part) => older.part.get(part)!)));
    if (by === undefined || Math.abs(by) < NEAR) return [];
    const loop = loops.find(({ driver, followers }) => driver === group.id || followers.includes(group.id));
    const place = { thing: group.id, travel: group.travel, from: group.modelledAt, to: placeOn(group, group.modelledAt + by) };
    // The steps move one of a loop, and its pin the others: only that one has a place where the cycle starts.
    return [{ place, starts: !loop || loop.driver === group.id, like: loop?.pin ?? `${drawnAs(group.id)} ${place.travel} ${place.from} ${place.to}` }];
  });
  for (const alike of Map.groupBy(elsewhere, ({ like }) => like).values()) {
    const places = alike.map(({ place }) => place);
    const within = places.every(({ travel, to }) => to >= 0 && to <= travel);
    const question = { id: `place:${places[0]!.thing}`, things: places.map(({ thing }) => thing), asks: "place" as const, places, suggested: within ? ("same" as const) : ("moved" as const) };
    if (ask(question, (answer) => answer === "moved" || (answer === "same" && within)) === "moved") continue;
    for (const { place, starts } of alike) {
      const group = kept.get(place.thing)!;
      stays.add(place.thing);
      kept.set(place.thing, { ...group, modelledAt: place.to, ...(starts && { startsAt: startOfCycle(group) }) });
    }
  }
  /** Where a thing's motion went in the machine: with its drawing, but for one that is only drawn at another place of it. */
  const world: (id: string) => Move = memo((id) => {
    const on = mount(id);
    const went = stays.has(id) ? frame(id) : drawn(id);
    return on ? after(world(on), after(undo(drawn(on)), went)) : went;
  });

  /** Whether `id` rides on `on`, right on it or on something in between. */
  const ridesOn = (id: string, on: string): boolean => {
    const below = things.get(id)?.on;
    return below !== undefined && (below === on || ridesOn(below, on));
  };

  // What moves each new part: what moved the old one, and for one that is new in or on something that moves, a question.
  const ownerNow = new Map([...owner].flatMap(([part, id]) => { const now = fates.get(part)!.now; return now ? [[now.path, id] as const] : []; }));
  for (const [id, paths] of given) if (paths.length > 0 && moving.some((thing) => thing.id === id)) for (const part of paths.flatMap(newer.under)) ownerNow.set(part, id);
  const regrouped = [...fates.values()].flatMap(({ old, now, pair }) => (now && pair?.regrouped && !owner.has(old.path) ? [now.path] : []));
  const newcomers = new Set([...match.added.parts, ...regrouped].filter((part) => !ownerNow.has(part)));
  const names = new Map(moving.flatMap(({ id, parts }) => parts.flatMap((path) => { const now = find(path); return now ? [[now, id] as const] : []; })));
  const ownersIn = memo((path) => newer.under(path).flatMap((part) => (newcomers.has(part) ? [] : [ownerNow.get(part)])));
  /** What moves the sub-assembly a new part is in: the thing that lists it, or one that moves everything else in it. */
  const movesAround = memo((part): string | undefined => {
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

  /** The new names of a thing's parts: a sub-assembly it named still stands for its parts, while all of them go with it. */
  const partsNow = ({ id, parts }: Belt | Group): string[] => {
    const mine = new Set([...fatesAt([...listed.get(id)!]).flatMap(({ now }) => now?.path ?? []), ...[...ownerNow].flatMap(([part, by]) => (by === id ? [part] : []))]);
    const stands = !moving.some((thing) => thing.id === id);
    const goes = (part: string) => stands || mine.has(part) || (ownerNow.has(part) && ridesOn(ownerNow.get(part)!, id));
    const now = new Set<string>();
    const name = (path: string): void => {
      const inside = newer.under(path);
      if (inside.every(goes)) now.add(path);
      else if (inside.some(goes)) newer.kids(path).forEach(name);
    };
    for (const path of given.get(id) ?? parts) {
      const is = given.has(id) ? path : find(path);
      // A path with no solid shape in either list, such as a sketch, stays.
      if (is !== null && (newer.under(is).length > 0 || older.under(path).length === 0)) name(is);
    }
    const isNamed = (path: string | undefined): boolean => path !== undefined && (now.has(path) || isNamed(holderOf(path)));
    for (const path of named([...mine].filter((part) => !isNamed(part)), newer)) now.add(path);
    return now.size > 0 ? [...now] : parts;
  };

  const height = up === "z" ? 2 : 1;
  const beltBox = memo((id) => boxOf(own(id).map((part) => older.part.get(part)!)));
  const belts = motion.belts.map((belt): Belt => {
    const top = boxMiddle(beltBox(belt.id)).map((value, axis) => (axis === height ? belt.surface : value)) as unknown as Point;
    return { ...belt, parts: partsNow(belt), direction: wayAfter(drawn(belt.id), belt.direction), surface: pointAfter(drawn(belt.id), top)[height] };
  });
  const groups = motion.groups.map((group): Group => {
    const parts = partsNow(group);
    if (group.kind === "carried") return { ...group, parts };
    const [now, went] = [kept.get(group.id)!, drawn(group.id)];
    const pinnedTo = now.pinnedTo && { pinnedTo: { ...now.pinnedTo, at: pointAfter(went, now.pinnedTo.at) } };
    const axis = wayAfter(went, now.axis);
    return now.kind === "turn" ? { ...now, parts, axis, origin: pointAfter(went, now.origin), ...pinnedTo } : { ...now, parts, axis, ...pinnedTo };
  });
  /** A station goes with the belt or mover the steps hold things on there, else with the belt under it, else with the carried thing drawn at it. */
  const stationWent = ({ name, at }: Station): Move => {
    const holder = motion.steps.flatMap((step) => (step.do === "run" && step.to === name ? [step.belt] : step.do === "pass" && step.at === name && !isCarried(things.get(step.to)) ? [step.to] : [])).find((id) => things.has(id));
    // A station of a mounted belt is a place on the belt as drawn.
    if (holder) return movers.has(holder) ? world(holder) : drawn(holder);
    const under = motion.belts.find(({ id }) => at.every((value, axis) => axis === height || (value >= beltBox(id)[0][axis]! && value <= beltBox(id)[1][axis]!)));
    const standing = motion.groups.find((group) => isCarried(group) && length(minus(boxMiddle(boxOf([...listed.get(group.id)!].map((part) => older.part.get(part)!))) as Station["at"], at)) <= AT_STATION);
    const thing = under ?? standing;
    return thing ? drawn(thing.id) : machineWent;
  };
  const stations = motion.stations.map((station) => ({ ...station, at: pointAfter(stationWent(station), station.at) }));

  const seen = (step: MotionStep): MotionStep => {
    if (!step.seeThrough) return step;
    const { seeThrough, ...rest } = step;
    const parts = findAll(find, seeThrough.parts);
    return { ...rest, ...(parts && { seeThrough: { ...seeThrough, parts } }) };
  };

  const stepsOf = ({ things: about }: UpdateQuestion) => motion.steps.filter((step) => step.do === "move" && about.includes(step.group)).length;
  questions.sort((a, b) => weight(a) - weight(b) || stepsOf(b) - stepsOf(a));
  // What an update before this one left to check is still to check, unless this one asks it anew.
  const stillOpen = (motion.toCheck ?? []).flatMap((question) => (questions.some(({ id }) => id === question.id) || !question.things.every((id) => things.has(id)) ? [] : [withPaths(question, find)]));
  const toCheck = [...questions.filter(({ id }) => open.has(id)), ...stillOpen];

  const { toCheck: _, ...rest } = motion;
  return {
    motion: { ...rest, belts, groups, stations, steps: steps.map(seen), ...(toCheck.length > 0 && { toCheck }) },
    questions,
    match,
    older,
    newer,
    fates,
    asked: new Set([...joined, ...questions.flatMap((question) => (question.asks === "which" ? [...question.old.flatMap(older.under), ...question.new.flatMap(newer.under)] : question.asks === "travel" ? question.parts.map(({ old }) => old) : []))]),
    drawnElsewhere: new Set([...owner].flatMap(([part, id]) => (elsewhere.some(({ place }) => place.thing === id || ridesOn(id, place.thing)) ? [part] : []))),
    wentWith(shows) {
      const moves = shows.map((shown) => {
        const id = things.has(shown) ? shown : owner.get(older.under(shown)[0] ?? "");
        return id !== undefined ? world(id) : (wayOfMost(fatesAt(older.under(shown))) ?? machineWent);
      });
      const [first] = moves;
      return first && moves.every((move) => agree(move, first, [[0, 0, 0], [1000, 0, 0], [0, 1000, 0]])) ? first : machineWent;
    },
  };
}

const isCarried = (thing: Belt | Group | undefined) => thing !== undefined && "kind" in thing && thing.kind === "carried";

/** The new paths of `paths` by `find`, without those that are gone, or undefined when none is left. */
export function findAll(find: (old: string) => string | null, paths: readonly string[] | undefined): string[] | undefined {
  const now = [...new Set((paths ?? []).flatMap((path) => find(path) ?? []))];
  return now.length > 0 ? now : undefined;
}

/** An open question of an update before, with the names its parts have now. */
function withPaths(question: UpdateQuestion, find: (old: string) => string | null): UpdateQuestion {
  if (question.asks === "joins") return { ...question, parts: findAll(find, question.parts) ?? question.parts };
  if (question.asks === "travel") return { ...question, parts: question.parts.map((part) => ({ ...part, new: find(part.new) ?? part.new })) };
  return question;
}

/** What matters most comes first: what has no parts, what can't stand where it is drawn, how far it goes, where it stands, and what is new on it. */
const weight = (question: UpdateQuestion) => (question.asks === "which" ? 0 : question.asks === "place" ? (question.suggested === "moved" ? 1 : 3) : question.asks === "travel" ? 2 : 4);

/**
 * Where a slide or turn stands that is drawn at `at`: on its travel when it is as near to it as a
 * drawing is exact. A turn that went past its start may as well have gone round.
 */
function placeOn(group: Mover, at: number): number {
  const round = group.kind === "turn" ? [at, at - 360, at + 360] : [at];
  const on = round.find((place) => place >= -NEAR && place <= group.travel + NEAR);
  return on === undefined ? Number(at.toFixed(3)) : Number(Math.min(Math.max(on, 0), group.travel).toFixed(3));
}

/** The number a new name has where the old one had the travel, such as 100 in "Cylinder 32-100" for "Cylinder 32-50" and a travel of 50. */
function strokeNamed(old: string, now: string, travel: number): number | undefined {
  const [was, is] = [old, now].map((path) => path.slice(path.lastIndexOf("/") + 1).match(/\d+(?:[.,]\d+)?/g)?.map((number) => Number(number.replace(",", "."))) ?? []) as [number[], number[]];
  const at = was.length === is.length ? was.findIndex((number, index) => number === travel && is[index] !== travel) : -1;
  return is[at] || undefined;
}
