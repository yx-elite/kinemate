import type { ChangeLine, Group, MotionFile, Placement, UpdateAnswers, UpdatePreview, UpdateQuestion } from "@kinemate/schema";
import { type ComparePlace, inScene } from "@kinemate/viewer";
import { listText, numberText, t } from "@kinemate/words";
import { designName } from "@/components/model/tree-rows";
import { axisName, snapped } from "@/components/motion/make-move";
import type { DotState } from "@/components/status-dot";

/** One answer to a question, as the helper takes it. */
export type Answer = UpdateAnswers[string];
/** The machine as it was before the update: what its belts and groups are called, and how it stands. */
export type Before = { motion: MotionFile; placed: Pick<Placement, "up" | "front"> };
/** One line of facts: what it is about, before and after. With no `was`, one value for both. */
export type Fact = { name: string; was?: string; is: string };
/** One question or one change, as the lists show it. `at` is its number among the ones like it, from 1. */
export type Item = { key: string; at: number; title: string; place: ComparePlace } & ({ question: UpdateQuestion } | { change: ChangeLine });

/** What stands for nothing. */
export const NONE = "–";
type Vec3 = readonly [number, number, number];

// ---- Names ----------------------------------------------------------------------------------------

/** A part's own name, without the number of its copy and without the mark some CAD programs put on a sub-assembly. */
export const nameOf = (path: string) => designName(path.slice(path.lastIndexOf("/") + 1)).replace(/ \(SUB\)$/, "");

/** More names than this are the parts of one thing: what holds them all says it better than any of them. */
const FEW = 6;

/** What several parts are called together: their one name, what holds them all when there are many, or else the biggest one's. */
export function titleOf(paths: readonly string[]): string {
  const names = new Set(paths.map(nameOf));
  if (names.size === 1) return paths.length > 1 ? t("compare.times", { name: nameOf(paths[0]!), count: paths.length }) : nameOf(paths[0]!);
  const steps = paths.map((path) => path.split("/"));
  const shared = steps[0]!.findIndex((step, at) => steps.some((other) => other[at] !== step));
  // The machine itself says nothing about its parts.
  return names.size > FEW && shared > 1 ? nameOf(steps[0]!.slice(0, shared).join("/")) : nameOf(paths[0]!);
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
const thingOf = ({ motion }: Before, id: string) => [...motion.groups, ...motion.belts].find((thing) => thing.id === id);
export const thingName = (before: Before, id: string) => thingOf(before, id)?.name ?? id;
const turns = (before: Before, id: string) => (thingOf(before, id) as Group | undefined)?.kind === "turn";

// ---- Lengths and ways -----------------------------------------------------------------------------

/** A place on a travel, or a length: millimetres, or degrees for a turn. */
export const amount = (value: number, degrees = false) => t(degrees ? "common.degrees" : "common.mm", { value: numberText(value, 1) });

/** How far something went and which way, seen from the machine's front, such as "20 mm up". Slanted ways only say how far. */
function wentText(by: Vec3, { placed }: Before): string {
  const [x, y, z] = inScene(by, placed);
  const far = Math.hypot(x, y, z);
  const length = amount(far);
  const along = (part: number) => Math.abs(part) > 0.98 * far;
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
  if (kind === "reshaped" && grew) return grewText(grew);
  if (kind === "reshaped" && old.length === 1 && now.length === 1) {
    const names = between(nameOf(old[0]!), nameOf(now[0]!));
    if (names) return t("compare.fromTo", { from: names.was, to: names.is });
  }
  return t(`compare.became.${kind}`);
}

const holderOf = (path: string) => nameOf(path.slice(0, path.lastIndexOf("/")));
const partsText = (count: number) => t("counts.parts", { count });

/** The two columns of a change in the table: how it was, and how it is now. */
export function changeSides(line: ChangeLine, before: Before): [was: string, is: string] {
  const { kind, old, new: now, parts } = line;
  if (kind === "removed") return [partsText(parts), t("compare.became.removed")];
  if (kind === "added") return [NONE, partsText(parts)];
  if (kind === "renamed") return [titleOf(old), titleOf(now)];
  if (kind === "regrouped") return [holderOf(old[0]!), holderOf(now[0]!)];
  const names = kind === "reshaped" && old.length === 1 && now.length === 1 ? between(nameOf(old[0]!), nameOf(now[0]!)) : null;
  return names ? [names.was, names.is] : [NONE, becameText(line, before)];
}

/** The facts of a change in its card. */
export function changeFacts(line: ChangeLine, before: Before): Fact[] {
  const { kind, old, new: now, parts, turned } = line;
  const facts: Fact[] = [];
  const [was, is] = [old[0] && titleOf(old), now[0] && titleOf(now)];
  if (was && is && was !== is) facts.push({ name: t("compare.facts.name"), was, is });
  if (kind === "moved") facts.push({ name: t("compare.facts.place"), was: NONE, is: [becameText(line, before), turned && line.by && t("compare.became.turned")].filter(Boolean).join(t("common.comma")) });
  if (kind === "reshaped") facts.push({ name: t("compare.facts.size"), was: NONE, is: line.grew ? grewText(line.grew) : t("compare.became.reshaped") });
  if (kind === "regrouped") facts.push({ name: t("compare.facts.inside"), was: holderOf(old[0]!), is: holderOf(now[0]!) });
  if (kind === "added") facts.push({ name: t("compare.facts.parts"), was: NONE, is: numberText(parts) });
  else if (kind === "removed") facts.push({ name: t("compare.facts.parts"), was: numberText(parts), is: t("compare.became.removed") });
  // Its card lists them by name under this.
  else if (partNames(line).length === 1) facts.push({ name: t("compare.facts.parts"), is: numberText(parts) });
  return facts;
}

/** The parts of a change by their names, each name once with how often it is there. */
export function partNames({ old, new: now }: ChangeLine): string[] {
  const names = Map.groupBy((now.length > 0 ? now : old).map(nameOf), (name) => name);
  return [...names].map(([name, all]) => (all.length > 1 ? t("compare.times", { name, count: all.length }) : name));
}

/** Whether a change touches something that moves: its motion then carries over. */
export const carriesMotion = ({ old }: ChangeLine, { motion }: Before) => {
  const holds = (holder: string, path: string) => path === holder || path.startsWith(`${holder}/`);
  return [...motion.groups, ...motion.belts].some(({ parts }) => parts.some((part) => old.some((path) => holds(part, path) || holds(path, part))));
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
        { name: t("compare.facts.parts"), was: NONE, is: numberText(question.parts.length) },
        { name: t("compare.facts.inside"), was: NONE, is: holderOf(question.parts[0]!) },
      ];
    case "which":
      return [{ name: t("compare.facts.parts"), was: numberText(question.old.length), is: t("compare.ask.which.found", { found: question.suggested.filter(Boolean).length, all: question.old.length }) }];
    case "way":
      return [{ name: motion, was: axisText(question.from as Vec3, turn), is: axisText(question.suggested as Vec3, turn) }];
    case "reach":
      return [{ name: t("compare.ask.reach.stopsAt"), was: amount(question.to, turn), is: NONE }, { name: motion, is: motionText(question.travel, turn) }];
  }
}

/** How many facts fit one cell of the table. */
const IN_A_CELL = 2;

/** The two columns of a question in the table. A value for both, such as its motion, says nothing of the change. */
export function questionSides(question: UpdateQuestion, before: Before): [was: string, is: string] {
  if (question.asks === "joins") return [NONE, whyText(question, before)];
  const facts = questionFacts(question, before).filter((fact) => fact.was !== undefined).slice(0, IN_A_CELL);
  const side = (which: "was" | "is") => facts.map((fact) => (fact[which] === NONE ? NONE : `${fact.name} ${fact[which]}`)).join(t("common.comma"));
  return [side("was"), side("is")];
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

const same = (a: Answer, b: Answer) => JSON.stringify(a) === JSON.stringify(b);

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
  if (!choice?.own) return choice?.label ?? "";
  if (choice.own === "thing") return t("compare.ask.joins.with", { name: thingName(before, answer as string) });
  const at = amount(answer as number, turns(before, question.things[0]!));
  return question.asks === "travel" ? t("compare.ask.travel.set", { travel: at }) : t("compare.ask.reach.at", { at });
}

/** The unit of the number you set yourself. */
export const unitOf = (question: UpdateQuestion, before: Before) => t(turns(before, question.things[0]!) ? "common.unit.degrees" : "common.unit.mm");

/** The things of the machine that something new can move with, by name. */
export const thingsToJoin = ({ motion }: Before) => [...motion.groups, ...motion.belts].map(({ id, name }) => ({ value: id, label: name })).sort((a, b) => a.label.localeCompare(b.label));

// ---- Where they are -------------------------------------------------------------------------------

const within = (holder: string, path: string) => path === holder || path.startsWith(`${holder}/`);

/** Where the parts of a belt or group are in both files. Those that didn't change have their old paths there too, but for a holder with a new name. */
function placeOfThing(id: string, before: Before, { parts, changes }: UpdatePreview): ComparePlace {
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
function placeOfQuestion(question: UpdateQuestion, before: Before, preview: UpdatePreview): ComparePlace {
  if (question.asks === "travel") return { old: question.parts.map((part) => part.old), new: question.parts.map((part) => part.new) };
  if (question.asks === "joins") return { old: [], new: question.parts };
  if (question.asks === "which") return { old: question.old, new: question.new };
  const places = (question.asks === "reach" ? [...question.things, question.thing] : question.things).map((id) => placeOfThing(id, before, preview));
  return { old: places.flatMap(({ old }) => old), new: places.flatMap(({ new: now }) => now) };
}

/** Every question and every change, as the lists show them. */
export function itemsOf(preview: UpdatePreview, before: Before): { questions: Extract<Item, { question: UpdateQuestion }>[]; changes: Extract<Item, { change: ChangeLine }>[] } {
  return {
    questions: preview.questions.map((question, at) => ({ key: question.id, at: at + 1, title: askedAbout(question, before), place: placeOfQuestion(question, before, preview), question })),
    changes: preview.changes.map((change, at) => ({ key: `${change.kind}:${change.old[0] ?? ""}:${change.new[0] ?? ""}`, at: at + 1, title: titleOf(change.new.length > 0 ? change.new : change.old), place: { old: change.old, new: change.new }, change })),
  };
}
/** The item a part of the 3D view belongs to: a question's before a change's. */
export const itemAt = (items: readonly Item[], side: "before" | "after", path: string) => items.find(({ place }) => place[side === "before" ? "old" : "new"].some((part) => within(part, path)));
