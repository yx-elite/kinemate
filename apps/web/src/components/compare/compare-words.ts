import { type ChangeLine, type Cycle, cycleAsked, type Group, type MotionFile, type Placement, saidCycle, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { type CompareMeasure, type ComparePlace, inScene } from "@kinemate/viewer";
import { listText, numberText, t, told } from "@kinemate/words";
import { designName } from "@/components/model/tree-rows";
import { axisName, snapped } from "@/components/motion/make-move";
import type { DotState } from "@/components/status-dot";
import type { Preview } from "./use-preview";

/** One answer to a question, as the helper takes it. */
export type Answer = UpdateAnswers[string];
/** The machine as it was before: what its belts and groups are called, and how it stands. With two files only to look at, `motion` is null: nothing carries over. `cycles` are its cycles by name. */
export type Before = { motion: MotionFile | null; placed: Pick<Placement, "up" | "front">; cycles?: readonly Pick<Cycle, "id" | "name">[] };
/** One line of facts: what it is about, before and after. With no `was`, one value for both. */
export type Fact = { name: string; was?: string; is: string };
/** One question or one change, as the lists show it. `at` is its number among the ones like it, from 1. `names` are what the parts of a change are called. */
export type Item = { key: string; at: number; title: string; place: ComparePlace } & ({ question: UpdateQuestion } | { change: ChangeLine; names: Named[] });
/** Parts of one name: how many there are, and the name they had when it was another. */
export type Named = { name: string; was?: string; count: number };

type Vec3 = readonly [number, number, number];

// ---- Names ----------------------------------------------------------------------------------------

/** A part's own name, without the number of its copy and without the mark some CAD programs put on a sub-assembly. */
export const nameOf = (path: string) => designName(path.slice(path.lastIndexOf("/") + 1)).replace(/ \(SUB\)$/, "");

/** More names than this are the parts of one thing: what holds them all says it better than any of them. */
const FEW = 6;

/** What several parts are called together: their one name, what holds them all when there are many, or else the biggest one's and how many names more there are. */
export function titleOf(paths: readonly string[]): string {
  const names = new Set(paths.map(nameOf));
  if (names.size === 1) return paths.length > 1 ? t("compare.times", { name: nameOf(paths[0]!), count: paths.length }) : nameOf(paths[0]!);
  const steps = paths.map((path) => path.split("/"));
  const shared = steps[0]!.findIndex((step, at) => steps.some((other) => other[at] !== step));
  // The machine itself says nothing about its parts.
  if (names.size > FEW && shared > 1) return t("compare.partsOf", { name: nameOf(steps[0]!.slice(0, shared).join("/")) });
  // Screws among them go without saying.
  const [first, ...more] = [...names].filter((name) => !SMALL.test(name));
  if (!first) return nameOf(paths[0]!);
  return more.length > 0 ? t("compare.andMore", { name: first, count: more.length }) : first;
}

/** Two names of one thing: the words both share, and the ones only one of them has, such as "Slide Cylinder" and "SC-20" with "SC-20-80". Null when that would leave one of them empty. */
function between(was: string, is: string): { shared: string; was: string; is: string } | null {
  const [old, now] = [was.split(" "), is.split(" ")];
  const least = Math.min(old.length, now.length);
  let start = 0;
  while (start < least && old[start] === now[start]) start++;
  let end = 0;
  while (end < least - start && old.at(-1 - end) === now.at(-1 - end)) end++;
  const middle = (words: string[]) => words.slice(start, words.length - end).join(" ");
  if (!middle(old) || !middle(now)) return null;
  return { shared: [...old.slice(0, start), ...old.slice(old.length - end)].join(" "), was: middle(old), is: middle(now) };
}

/** The belt or moving group with this id. */
const thingOf = ({ motion }: Before, id: string) => [...(motion?.groups ?? []), ...(motion?.belts ?? [])].find((thing) => thing.id === id);
export const thingName = (before: Before, id: string) => thingOf(before, id)?.name ?? id;
const turns = (before: Before, id: string) => (thingOf(before, id) as Group | undefined)?.kind === "turn";

// ---- Lengths and ways -----------------------------------------------------------------------------

/** A place on a travel, or a length: millimetres, or degrees for a turn. */
export const amount = (value: number, degrees = false) => t(degrees ? "common.degrees" : "common.mm", { value: numberText(value, 1) });

/** Whether a way goes along one axis of the machine: more than this share of it does. */
const STRAIGHT = 0.98;
const straight = (by: Vec3) => by.some((part) => Math.abs(part) > STRAIGHT * Math.hypot(...by));

/** How far something went and which way, seen from the machine's front, such as "20 mm up". Slanted ways only say how far. */
function wentText(by: Vec3, { placed }: Before): string {
  const [x, y, z] = inScene(by, placed);
  const far = Math.hypot(x, y, z);
  const length = amount(far);
  const along = (part: number) => Math.abs(part) > STRAIGHT * far;
  if (along(z)) return t(z > 0 ? "compare.became.up" : "compare.became.down", { length });
  if (along(x)) return t(x > 0 ? "compare.became.right" : "compare.became.left", { length });
  if (along(y)) return t(y > 0 ? "compare.became.behind" : "compare.became.front", { length });
  return t("compare.became.movedBy", { length });
}

/** How much longer or shorter the side is that changed most. */
function grewText(grew: Vec3): string {
  const most = grew.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
  return t(most > 0 ? "compare.became.longer" : "compare.became.shorter", { length: amount(Math.abs(most)) });
}

/** The side of a part's box that changed most: before and after. */
function sideNow(was: Vec3, is: Vec3): [string, string] {
  const at = is.reduce((most, side, index) => (Math.abs(side - was[index]!) > Math.abs(is[most]! - was[most]!) ? index : most), 0);
  return [amount(was[at]!), amount(is[at]!)];
}

// ---- Changes --------------------------------------------------------------------------------------

/** The dot of a change: the same colours as the parts have in 3D. Only a name or an assembly that changed shows nothing there. */
export const DOT: Record<ChangeLine["kind"], DotState> = { moved: "busy", reshaped: "busy", added: "ok", removed: "bad", regrouped: "empty", renamed: "empty" };

/** What became of the parts of a line, in a few words. */
export function becameText({ kind, by, turned, grew, old, new: now }: ChangeLine, before: Before): string {
  if (kind === "moved") return by && by.some((part) => part !== 0) ? wentText(by, before) : t(turned ? "compare.became.turned" : "compare.became.moved");
  const names = kind === "reshaped" ? nameTurn(old, now) : null;
  if (grew && (!names || names.size)) return grewText(grew);
  if (!names) return t(`compare.became.${kind}`);
  return names.size ? t("compare.fromTo", { from: names.was, to: names.is }) : t("compare.became.reshapedWas", { name: names.was });
}

/** The words of its name that changed, for one part or assembly: "L3750" and "L4050". */
const renamed = (old: readonly string[], now: readonly string[]) => (old.length === 1 && now.length === 1 ? between(nameOf(old[0]!), nameOf(now[0]!)) : null);

/** The new name of one part or assembly and the one it had. With only another `size` in it, the words that changed say it. Null when it kept its name. */
function nameTurn(old: readonly string[], now: readonly string[]): { was: string; is: string; size: boolean } | null {
  if (old.length !== 1 || now.length !== 1) return null;
  const [was, is] = [nameOf(old[0]!), nameOf(now[0]!)];
  if (was === is) return null;
  const sizeless = (name: string) => name.replace(/\d+([.,]\d+)*/g, "#");
  const words = sizeless(was) === sizeless(is) ? between(was, is) : null;
  return words ? { was: words.was, is: words.is, size: true } : { was, is, size: false };
}

const holderOf = (path: string) => nameOf(path.slice(0, path.lastIndexOf("/")));

/** What changed, as was and is, where a change has both: a `size` in its name, a new name, or another assembly. */
export function turnOf({ kind, old, new: now }: ChangeLine): { was: string; is: string; size?: boolean } | null {
  if (kind === "reshaped" || kind === "moved") return nameTurn(old, now);
  if (kind === "renamed") return { was: titleOf(old), is: titleOf(now) };
  if (kind === "regrouped") return { was: holderOf(old[0]!), is: holderOf(now[0]!) };
  return null;
}

/** What happened, with how far it went: "Moved 300 mm right". */
function happened(line: ChangeLine, before: Before): string {
  const { kind, by, turned, grew } = line;
  if (kind === "moved" && by?.some((part) => part !== 0)) {
    const far = wentText(by, before);
    if (!straight(by)) return far;
    return t(turned ? "compare.became.wentTurned" : "compare.became.went", { far });
  }
  return kind === "reshaped" && !grew ? t("compare.became.reshaped") : becameText({ ...line, old: [], new: [] }, before);
}

/** The facts of a change in its card. Its parts are listed under them when they have several names. */
export function changeFacts(line: ChangeLine, before: Before): Fact[] {
  const { kind, old, new: now, by, parts } = line;
  const facts: Fact[] = [{ name: t("compare.facts.change"), is: happened(line, before) }];
  if (kind === "moved" && by) {
    const signed = inScene(by, before.placed).map((part) => Math.round(part * 10) / 10 || 0);
    facts.push({ name: t("compare.facts.along"), is: t("common.mm", { value: signed.map((part) => (part > 0 ? "+" : "") + numberText(part, 1)).join(", ") }) });
  }
  const turn = turnOf(line);
  if (turn) facts.push({ name: t(kind === "regrouped" ? "compare.facts.inside" : turn.size ? "compare.facts.size" : "compare.facts.name"), was: turn.was, is: turn.is });
  const all = now.length > 0 ? now : old;
  if (all.length === 1 && kind !== "regrouped" && all[0]!.includes("/")) facts.push({ name: t("compare.facts.inside"), is: holderOf(all[0]!) });
  if (new Set(all.map(nameOf)).size === 1) facts.push({ name: t("compare.facts.parts"), is: numberText(parts) });
  // What went took its motion with it, and a question asks when that isn't right.
  if (kind !== "removed" && before.motion) facts.push({ name: t("compare.motion"), is: t(carriesMotion(line, before) ? "compare.carriesOver" : "compare.noMotion") });
  return facts;
}

/** Screws and the like. It only says what comes last in a list or needs no word in a title, so a ball screw among them does no harm. */
const SMALL = /\b(screws?|bolts?|nuts?|washers?|rivets?)\b|\b(ISO|DIN) ?\d/i;

/** The parts of a change by their names, each once with how often it is there, and with the name it had: `had` says it by the new path. Screws and the like come after what they hold. */
export function nameCounts({ old, new: now }: ChangeLine, had: ReadonlyMap<string, string> = new Map()): Named[] {
  const parts = (now.length > 0 ? now : old).map((path) => {
    const [name, was] = [nameOf(path), nameOf(had.get(path) ?? path)];
    return { name, ...(was !== name && { was }) };
  });
  const names = Map.groupBy(parts, ({ name, was }) => `${name}\n${was ?? ""}`);
  return [...names.values()].map((same) => ({ ...same[0]!, count: same.length })).sort((a, b) => Number(SMALL.test(a.name)) - Number(SMALL.test(b.name)));
}

/** What a dimension on the machine says of the one you look at: how far it went, or how long it is and was. Null when no straight line can say it. */
export function measureOf(item: Item, before: Before): CompareMeasure | null {
  const is = (mm: number) => amount(mm);
  const sizes = (place: ComparePlace): CompareMeasure => {
    const names = renamed(place.old, place.new);
    return { shows: "size", ...place, is: (mm) => amount(nominal(mm, names?.is)), was: (mm) => t("compare.was", { size: amount(nominal(mm, names?.was)) }) };
  };
  if ("change" in item) {
    const { kind, by, old, new: now } = item.change;
    if (kind === "moved" && by && straight(by)) {
      const place = areAlike(item.change) ? pairOf(item.change) : item.place;
      return place && { shows: "went", ...place, is };
    }
    return kind === "reshaped" && old.length === 1 && now.length === 1 ? sizes(item.place) : null;
  }
  const { question, place } = item;
  if (question.asks === "travel") {
    // The part whose size changed most says it best.
    const grown = (part: (typeof question.parts)[number]) => Math.max(...part.is.map((side, at) => Math.abs(side - part.was[at]!)));
    const most = question.parts.reduce((a, b) => (grown(b) > grown(a) ? b : a));
    return sizes({ old: [most.old], new: [most.new] });
  }
  return question.asks === "place" && question.places.length === 1 && !turns(before, question.places[0]!.thing) ? { shows: "went", ...place, is } : null;
}

/** A length as the new words of a name give it, such as 4050 in "L4050" for a tray whose wires make it 4054.5: a drawing says that one too. */
const nominal = (mm: number, words = "") => (words.match(/\d+(\.\d+)?/g) ?? []).map(Number).find((size) => Math.abs(size - mm) < 0.01 * mm) ?? mm;

/** Several things that are alike, such as two stops: a line between all of them would stand in the air, so one of them is measured. */
const areAlike = ({ old, new: now }: ChangeLine) => old.length > 1 && old.length === now.length && new Set(now.map(nameOf)).size === 1;
/** The one of them to measure. Only the helper knows which one went where, so with no `pair` there is none. */
const pairOf = ({ pair }: ChangeLine): ComparePlace | null => (pair ? { old: [pair[0]], new: [pair[1]] } : null);

/** Whether a change touches something that moves: its motion then carries over. */
export const carriesMotion = ({ old }: ChangeLine, { motion }: Before) => {
  const holds = (holder: string, path: string) => path === holder || path.startsWith(`${holder}/`);
  return [...(motion?.groups ?? []), ...(motion?.belts ?? [])].some(({ parts }) => parts.some((part) => old.some((path) => holds(part, path) || holds(path, part))));
};

// ---- Questions ------------------------------------------------------------------------------------

/** What a question is about, by name. */
export const askedAbout = (question: UpdateQuestion, before: Before) => (question.asks === "joins" ? nameOf(question.parts[0]!) : listText(question.things.map((id) => thingName(before, id))));

const motionText = (travel: number, turn: boolean) => t(turn ? "compare.facts.turns" : "compare.facts.slides", { travel: amount(travel, turn) });
const axisText = (axis: Vec3, turn: boolean) => {
  const name = axisName(snapped(axis))?.replace("+", "") ?? listText(axis.map((part) => numberText(part, 2)));
  return t(turn ? "compare.ask.way.round" : "compare.ask.way.along", { axis: name });
};

/** A part's name up to its first number, which is a size it may no longer have: "Push Plate" for "Push Plate 200x80x10". */
const wordsOf = (name: string) => /^\D*(?=\s\S*\d)/.exec(name)?.[0].trim() || name;

/** One part with another size: what its name says of it, or else the side that changed. */
function resized({ old, new: now, was, is }: Extract<UpdateQuestion, { asks: "travel" }>["parts"][number]): Fact & { was: string } {
  const names = between(nameOf(old), nameOf(now));
  if (names) return { name: names.shared || nameOf(now), was: names.was, is: names.is };
  const [before, after] = sideNow(was, is);
  return { name: wordsOf(nameOf(now)), was: before, is: after };
}

/** Why it is asked, in one line. */
export function whyText(question: UpdateQuestion, before: Before): string {
  switch (question.asks) {
    case "travel": {
      const part = question.parts.find(({ old, new: now }) => nameOf(old) !== nameOf(now)) ?? question.parts[0]!;
      const { name, was, is } = resized(part);
      return nameOf(part.old) === nameOf(part.new) ? t("compare.sizeNow", { part: name, was, is }) : t("compare.isNow", { was, is });
    }
    case "place": {
      const { thing, from, to } = question.places[0]!;
      const group = thingOf(before, thing);
      if (!group || !("axis" in group) || group.kind === "turn") return t("compare.ask.place.why", { by: amount(to - from, true) });
      const long = Math.hypot(...group.axis);
      return t("compare.ask.place.why", { by: wentText(group.axis.map((part) => (part / long) * (to - from)) as unknown as Vec3, before) });
    }
    case "joins":
      return t("compare.ask.joins.why", { holder: holderOf(question.parts[0]!) });
    case "which":
      return question.new.length > 0 ? t("compare.ask.which.why", { count: question.new.length }) : t("compare.ask.which.gone");
    case "way":
      return t("compare.ask.way.why");
    case "reach":
      return t(question.does === "takes" ? "compare.ask.reach.takes" : "compare.ask.reach.puts", { thing: thingName(before, question.thing), off: amount(Math.hypot(...question.off)) });
  }
}

/** Which of several cycles a question is about: each has its own steps. Nothing to say of a machine with one. */
function inCycle(question: UpdateQuestion, { cycles = [] }: Before): Fact[] {
  const at = cycles.findIndex(({ id }) => id === cycleAsked(question));
  return cycles.length > 1 && at >= 0 ? [{ name: t("compare.cycle"), is: told(saidCycle(cycles[at]!, at)) }] : [];
}

/** What a question shows before its answers: how it was, and how it is now. */
export function questionFacts(question: UpdateQuestion, before: Before): Fact[] {
  const turn = turns(before, question.things[0]!);
  const motion = t("compare.motion");
  switch (question.asks) {
    case "travel":
      return [...question.parts.map(resized), { name: motion, is: motionText(question.travel, turn) }];
    case "place": {
      const [{ from, to, travel }] = question.places as [(typeof question.places)[number]];
      const drawn = (at: number) => t("compare.facts.of", { at: numberText(at, 1), travel: amount(travel, turn) });
      return [{ name: t("compare.facts.drawnAt"), was: drawn(from), is: drawn(to) }, { name: motion, is: motionText(travel, turn) }];
    }
    case "joins":
      return [
        { name: t("compare.facts.parts"), is: numberText(question.parts.length) },
        { name: t("compare.facts.inside"), is: holderOf(question.parts[0]!) },
      ];
    case "which":
      return [{ name: t("compare.facts.parts"), was: numberText(question.old.length), is: t("compare.ask.which.found", { found: question.suggested.filter(Boolean).length, all: question.old.length }) }];
    case "way":
      return [{ name: motion, was: axisText(question.from as Vec3, turn), is: axisText(question.suggested as Vec3, turn) }];
    case "reach":
      return [...inCycle(question, before), { name: t("compare.ask.reach.stopsAt"), is: amount(question.to, turn) }, { name: motion, is: motionText(question.travel, turn) }];
  }
}

/** One answer to choose. `answer` is what it says to the helper, and `own` stands for one you set yourself: a number, or another thing that moves. */
export type Choice = { value: string; label: string; why?: string; suggested?: true; answer: Answer; own?: "number" | "thing" };

/** The answers to choose from, the suggested one first. None for a question that needs a part picked for each old one, or that no single answer solves. */
export function choicesOf(question: UpdateQuestion, before: Before): Choice[] {
  const turn = turns(before, question.things[0]!);
  switch (question.asks) {
    case "travel":
      return [
        { value: "keep", label: t(question.suggested === question.travel ? "compare.ask.travel.keep" : "compare.ask.travel.set", { travel: amount(question.suggested, turn) }), suggested: true, answer: question.suggested },
        { value: "own", label: t("compare.ask.travel.other"), answer: question.named ?? question.travel, own: "number" },
      ];
    case "place": {
      const outside = question.places.some(({ to, travel }) => to < 0 || to > travel);
      const same: Choice = { value: "same", label: t("compare.ask.place.same"), why: t("compare.ask.place.sameWhy"), answer: "same" };
      const moved: Choice = { value: "moved", label: t("compare.ask.place.moved"), answer: "moved" };
      const both = outside ? [moved] : question.suggested === "same" ? [same, moved] : [moved, same];
      // The drawing may show it somewhere else on its travel just as well.
      const others = (question.others ?? []).map((at): Choice => ({ value: `at-${at}`, label: t("compare.ask.place.sameAt", { at: amount(at, turn) }), answer: at }));
      return [...both.map((choice) => (choice.value === question.suggested ? { ...choice, suggested: true as const } : choice)), ...others];
    }
    case "joins": {
      const withOne = (id: string): Choice => ({ value: id, label: t("compare.ask.joins.with", { name: thingName(before, id) }), answer: id });
      const still: Choice = { value: "", label: t("compare.ask.joins.still"), answer: null };
      const known = [...new Set([question.suggested, ...question.things])].filter((id) => id !== null).map(withOne);
      const ordered = question.suggested === null ? [still, ...known] : [...known, still];
      return [...ordered.map((choice, at) => (at === 0 ? { ...choice, suggested: true as const } : choice)), { value: "own", label: t("compare.ask.joins.other"), answer: question.suggested, own: "thing" }];
    }
    case "way":
      return [
        { value: "now", label: axisText(question.suggested as Vec3, turn), suggested: true, answer: question.suggested },
        ...(question.others ?? []).map((axis, at): Choice => ({ value: `other-${at}`, label: axisText(axis as Vec3, turn), answer: axis })),
        { value: "before", label: t("compare.ask.way.before"), why: axisText(question.from as Vec3, turn), answer: question.from },
      ];
    case "reach":
      if (question.steps.length === 0) return [];
      return [
        { value: "now", label: t("compare.ask.reach.at", { at: amount(question.suggested, turn) }), suggested: true, answer: question.suggested },
        { value: "keep", label: t("compare.ask.reach.keep", { at: amount(question.to, turn) }), answer: question.to },
        { value: "own", label: t("compare.ask.reach.other"), answer: question.suggested, own: "number" },
      ];
    case "which":
      return [];
  }
}

export const same = (a: Answer, b: Answer) => JSON.stringify(a) === JSON.stringify(b);

/** The answer a question has now: yours, or the suggested one. */
export const answerOf = (question: UpdateQuestion, answers: UpdateAnswers): Answer => (question.id in answers ? answers[question.id]! : question.suggested);

/** Whether a question still has the answer Kinemate would give. */
export const isSuggested = (question: UpdateQuestion, answer: Answer) => same(answer, question.suggested);

/** The choice that says `answer`, or the one for your own when none does. */
export function chosenOf(choices: readonly Choice[], answer: Answer): Choice | undefined {
  return choices.find((choice) => !choice.own && same(choice.answer, answer)) ?? choices.find(({ own }) => own);
}

/** The answer in a few words, for the lists. */
export function answerText(question: UpdateQuestion, answer: Answer, before: Before): string {
  if (question.asks === "which") return t("compare.ask.which.found", { found: (answer as (string | null)[]).filter(Boolean).length, all: question.old.length });
  if (question.asks === "reach" && question.steps.length === 0) return t("compare.ask.reach.keep", { at: amount(question.to, turns(before, question.things[0]!)) });
  const choice = chosenOf(choicesOf(question, before), answer);
  // Kinora may name a way that is none of the choices.
  if (!choice && question.asks === "way") return axisText(answer as unknown as Vec3, turns(before, question.things[0]!));
  if (!choice?.own) return choice?.label ?? "";
  if (choice.own === "thing") return t("compare.ask.joins.with", { name: thingName(before, answer as string) });
  const at = amount(answer as number, turns(before, question.things[0]!));
  return question.asks === "travel" ? t("compare.ask.travel.set", { travel: at }) : t("compare.ask.reach.at", { at });
}

/** The unit of the number you set yourself. */
export const unitOf = (question: UpdateQuestion, before: Before) => t(turns(before, question.things[0]!) ? "common.unit.degrees" : "common.unit.mm");

/** The things of the machine that something new can move with, by name. */
export const thingsToJoin = ({ motion }: Before) => [...(motion?.groups ?? []), ...(motion?.belts ?? [])].map(({ id, name }) => ({ value: id, label: name })).sort((a, b) => a.label.localeCompare(b.label));

// ---- Where they are -------------------------------------------------------------------------------

const within = (holder: string, path: string) => path === holder || path.startsWith(`${holder}/`);

/** Where the parts of a belt or group are in both files. Those that didn't change have their old paths there too, but for a holder with a new name. */
function placeOfThing(id: string, before: Before, { parts, changes }: Preview): ComparePlace {
  const old = [...(thingOf(before, id)?.parts ?? [])];
  const moved = [...parts.moved, ...parts.reshaped].filter(([was]) => old.some((part) => within(part, was)));
  if (moved.length > 0) return { old: moved.map(([was]) => was), new: moved.map(([, is]) => is) };
  const names = changes.filter(({ kind, old: was, new: is }) => kind === "renamed" && was.length === 1 && is.length === 1);
  const now = old.map((part) => {
    const named = names.find(({ old: [was] }) => within(was!, part));
    return named ? named.new[0]! + part.slice(named.old[0]!.length) : part;
  });
  return { old, new: now };
}

/** Where a question's parts are in both files. */
function placeOfQuestion(question: UpdateQuestion, before: Before, preview: Preview): ComparePlace {
  if (question.asks === "travel") return { old: question.parts.map((part) => part.old), new: question.parts.map((part) => part.new) };
  if (question.asks === "joins") return { old: [], new: question.parts };
  if (question.asks === "which") return { old: question.old, new: question.new };
  const places = (question.asks === "reach" ? [...question.things, question.thing] : question.things).map((id) => placeOfThing(id, before, preview));
  return { old: places.flatMap(({ old }) => old), new: places.flatMap(({ new: now }) => now) };
}

/** Every question and every change, as the lists show them. Two files only to look at have no questions. */
export function itemsOf(preview: Preview, before: Before): { questions: Extract<Item, { question: UpdateQuestion }>[]; changes: Extract<Item, { change: ChangeLine }>[] } {
  const had = new Map([...preview.parts.moved, ...preview.parts.reshaped].map(([old, now]) => [now, old]));
  return {
    questions: ("questions" in preview ? preview.questions : []).map((question, at) => ({ key: question.id, at: at + 1, title: askedAbout(question, before), place: placeOfQuestion(question, before, preview), question })),
    changes: preview.changes.map((change, at) => ({ key: `${change.kind}:${change.old[0] ?? ""}:${change.new[0] ?? ""}`, at: at + 1, title: titleOf(change.new.length > 0 ? change.new : change.old), place: { old: change.old, new: change.new }, change, names: nameCounts(change, had) })),
  };
}
/** The item a part of the 3D view belongs to: a question's before a change's. */
export const itemAt = (items: readonly Item[], side: "before" | "after", path: string) => items.find(({ place }) => place[side === "before" ? "old" : "new"].some((part) => within(part, path)));
