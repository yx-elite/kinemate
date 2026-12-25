import type { Said } from "@kinemate/words";
import { z } from "zod";
import { type Allowance, type Approval, Belt, type ChangedGroup, type ChangedStep, type CycleStep, Group, type GroupHold, MotionStep, type MoveProfile, type Proposal, ProposalId, proposalProblems, type Start, Station, type StepTime, type ToolboxChange, waitsFor } from "./ai-run.ts";
import { addProblem } from "./said.ts";

// A module's motion: what moves, as accepted from Kinora's proposal, and the machine's cycle as
// steps on a timeline. The timeline, the player, the cycle time and Kinora all read this one file.
// See docs/motion.md.

/** A short name for a step, such as "s1" or "stop1-down". */
const Id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(40);
/** Seconds, more than none. */
const Seconds = z.number().positive().finite();

/**
 * The named profiles: an air cylinder leaves fast and is cushioned at its end, on straight ramps;
 * smooth eases both ways on S-curves; even keeps one speed.
 */
export const PROFILES = { air: { speedUp: 0.1, slowDown: 0.3, soft: 0 }, smooth: { speedUp: 0.4, slowDown: 0.4, soft: 1 }, even: { speedUp: 0, slowDown: 0, soft: 0 } } as const;

/**
 * <workspace>/modules/<module>/motion.json, written only by the module's builder: the belts,
 * groups and stations accepted from Kinora's proposals, the cycle's steps, and the cycle time you
 * aim for, if any. `fromProposal` is the newest proposal taken whole: while a newer one is not, it
 * shows as Kinora's draft. Left out while steps were taken one by one from a first proposal.
 */
export const MotionFile = z
  .object({
    format: z.literal(1),
    fromProposal: ProposalId.optional(),
    belts: z.array(Belt),
    groups: z.array(Group),
    stations: z.array(Station),
    steps: z.array(MotionStep),
    target: Seconds.optional(),
  })
  .superRefine((motion, context) => {
    for (const said of motionProblems(motion)) addProblem(context, said);
  });
export type MotionFile = z.infer<typeof MotionFile>;

/** What doesn't fit together in a motion file: the proposal's checks. */
export const motionProblems = (motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">): Said[] => proposalProblems({ belts: motion.belts, groups: motion.groups, stations: motion.stations, cycle: motion.steps });

/**
 * One edit to a motion file, yours or Kinora's: a step put in place of the step with the same id, a
 * new step (at its place in the list, or last), a step taken away, what moves (belts, groups and
 * stations), the proposal taken whole (null for none), or the cycle time you aim for (null for
 * none). Every edit, its undo and redo, takes this one path, so the same change can be saved,
 * checked and played as a gesture on the timeline.
 */
export const MotionChange = z.discriminatedUnion("change", [
  z.object({ change: z.literal("step"), step: MotionStep }),
  z.object({ change: z.literal("add"), step: MotionStep, at: z.int().nonnegative().optional() }),
  z.object({ change: z.literal("remove"), id: Id }),
  z.object({ change: z.literal("found"), belts: z.array(Belt), groups: z.array(Group), stations: z.array(Station) }),
  z.object({ change: z.literal("from"), proposal: ProposalId.nullable() }),
  z.object({ change: z.literal("target"), target: Seconds.nullable() }),
]);
export type MotionChange = z.infer<typeof MotionChange>;

/** A motion with nothing in it: where steps taken one by one from a first proposal start. */
export const EMPTY_MOTION: MotionFile = { format: 1, belts: [], groups: [], stations: [], steps: [] };

/**
 * The motion file with `changes` made, in order. Not checked: parse the result with `MotionFile` to
 * refuse a change that makes a loop or moves past a group's travel. Changing or removing a step no
 * file has is an error, and so is adding one it has.
 */
export function applyChanges(motion: MotionFile, changes: readonly MotionChange[]): MotionFile {
  let next = motion;
  const has = (id: string) => next.steps.some((found) => found.id === id);
  for (const change of changes) {
    switch (change.change) {
      case "target": {
        const { target: _, ...rest } = next;
        next = change.target === null ? rest : { ...rest, target: change.target };
        break;
      }
      case "from": {
        const { fromProposal: _, ...rest } = next;
        next = change.proposal === null ? rest : { ...rest, fromProposal: change.proposal };
        break;
      }
      case "found":
        next = { ...next, belts: change.belts, groups: change.groups, stations: change.stations };
        break;
      case "add": {
        if (has(change.step.id)) throw new Error(`The motion already has a step "${change.step.id}".`);
        const steps = [...next.steps];
        steps.splice(change.at ?? steps.length, 0, change.step);
        next = { ...next, steps };
        break;
      }
      case "remove":
        if (!has(change.id)) throw new Error(`The motion has no step "${change.id}".`);
        next = { ...next, steps: next.steps.filter((found) => found.id !== change.id) };
        break;
      case "step":
        if (!has(change.step.id)) throw new Error(`The motion has no step "${change.step.id}".`);
        next = { ...next, steps: next.steps.map((found) => (found.id === change.step.id ? change.step : found)) };
        break;
    }
  }
  return next;
}

/** The changes that make `from` into `to`: how undo and redo go back and forth. */
export function changesBetween(from: MotionFile, to: MotionFile): MotionChange[] {
  const before = new Map(from.steps.map((found) => [found.id, found]));
  const after = new Set(to.steps.map((found) => found.id));
  const changes: MotionChange[] = from.steps.filter((found) => !after.has(found.id)).map((found) => ({ change: "remove", id: found.id }));
  // Added in the order of `to`, each at its own place, so the list comes out in the same order.
  to.steps.forEach((found, at) => {
    if (!before.has(found.id)) changes.push({ change: "add", step: found, at });
  });
  for (const found of to.steps) if (before.has(found.id) && !sameStep(before.get(found.id), found)) changes.push({ change: "step", step: found });
  if (stable([from.belts, from.groups, from.stations]) !== stable([to.belts, to.groups, to.stations])) changes.push({ change: "found", belts: to.belts, groups: to.groups, stations: to.stations });
  if (from.fromProposal !== to.fromProposal) changes.push({ change: "from", proposal: to.fromProposal ?? null });
  if (from.target !== to.target) changes.push({ change: "target", target: to.target ?? null });
  return changes;
}

/** Two start rules that start a step at the same moment: no wait and a wait of 0 are the same. */
const sameStart = (a: Start, b: Start) => JSON.stringify({ ...a, wait: a.wait || undefined }) === JSON.stringify({ ...b, wait: b.wait || undefined });

/** Two profiles alike: the same name, or the same shares and softness. */
const sameProfile = (a: MoveProfile, b: MoveProfile) => (typeof a === "string" || typeof b === "string" ? a === b : a.speedUp === b.speedUp && a.slowDown === b.slowDown && (a.soft ?? 0) === (b.soft ?? 0));

/** What a step's approval guards, as a draft step or a motion step has it. A draft leaves the profile out to keep the step's own, and a run's station. */
type Guarded = { do: "move"; group: string; to: number; time: number; profile?: MoveProfile } | { do: "run"; belt: string; time: number; to?: string } | { do: "pass"; thing: string; to: string; at?: string; time: number };

/** What a step moves, runs or passes: the belt or group its row on the timeline belongs to. */
export const ownerOf = (step: { do: "move"; group: string } | { do: "run"; belt: string } | { do: "pass"; thing: string }): string => (step.do === "move" ? step.group : step.do === "run" ? step.belt : step.thing);

/**
 * What changed between an approved step and another version of it, beyond its start: what it moves,
 * where it goes (`to`, and `at` for a pass), its time (and so its speed) or its profile. In the
 * words Kinora reads. A draft's run that names no station keeps the step's own.
 */
function changedFields(approved: Guarded, other: Guarded): string[] {
  if (approved.do !== other.do || ownerOf(approved) !== ownerOf(other)) return ["what it moves"];
  const fields: string[] = [];
  if (approved.do === "move" && other.do === "move") {
    if (approved.to !== other.to) fields.push('"to"');
  } else if (approved.do === "run" && other.do === "run") {
    if (other.to !== undefined && approved.to !== other.to) fields.push('"to"');
  } else if (approved.do === "pass" && other.do === "pass") {
    if (approved.to !== other.to) fields.push('"to"');
    if (approved.at !== other.at) fields.push('"at"');
  }
  if (approved.time !== other.time) fields.push('"time"');
  if (approved.do === "move" && other.do === "move" && other.profile !== undefined && approved.profile !== undefined && !sameProfile(approved.profile, other.profile)) fields.push('"profile"');
  return fields;
}

/** True when two versions of a step differ at most in their start: the change an approval allows. */
export const sameBeyondStart = (a: Guarded, b: Guarded) => changedFields(a, b).length === 0;

/** "a", "a or b", "a, b or c". */
const either = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`);

/** Why Kinora may not remove the approved step `id`, or change its `fields`, in the words the tool box uses too. */
const refusal = (id: string, fields?: string[]) => `Step "${id}" is approved by the engineer. ${fields ? `You may only move its start, not change ${either(fields)}.` : "You can't remove it."} Ask first with ask_to_change_approved.`;

/**
 * The approved steps of `steps` that `allowed` lets Kinora change: each still approved as the
 * engineer saw it when they said yes. A step approved again since, or a plain id from an older file,
 * is not let through.
 */
export function allowedIn(allowed: readonly (Allowance | string)[] | undefined, steps: readonly MotionStep[]): Set<string> {
  const yes = new Set((allowed ?? []).flatMap((one) => (typeof one === "string" ? [] : [`${one.id} ${one.at}`])));
  return new Set(steps.flatMap((found) => (found.approved && yes.has(`${found.id} ${found.approved.at}`) ? [found.id] : [])));
}

/** What a slide or turn does that its approved steps count on, beyond its kind: the way it goes, how far, and for a turn the point it turns about. */
const SHAPE = ["axis", "origin", "travel"] as const;

/**
 * What changed, between a group an approved step moves and another version of it, that changes the
 * step: its kind, or it is gone ("its group"), or its axis, origin or travel. A carried thing has none.
 */
function groupFields(approved: Group | undefined, other: Group | undefined): string[] {
  if (!approved || approved.kind === "carried") return [];
  if (!other || other.kind !== approved.kind) return ["its group"];
  const own = (group: Group, key: string) => stable((group as Record<string, unknown>)[key] ?? null);
  const changed = SHAPE.filter((key) => own(approved, key) !== own(other, key));
  return changed.length === 0 ? [] : [`its group's ${either(changed.map((key) => `"${key}"`))}`];
}

/** `group` with the way, travel and point it turns about of `approved`, or `approved` itself when the two are not of one kind. */
const withShape = (group: Group, approved: Group): Group =>
  group.kind !== approved.kind ? approved : ({ ...group, ...Object.fromEntries(SHAPE.flatMap((key) => (key in approved ? [[key, (approved as Record<string, unknown>)[key]]] : []))) } as Group);

/**
 * How a proposal breaks the engineer's approvals, in plain words for Kinora: an approved step whose
 * time, profile, `to` or what it moves changed, or whose group's axis, origin or travel changed, or
 * that is gone, unless the proposal's `allowed` lets it (`allowedIn`). Moving its start is fine.
 * The tool box checks the same, in the same words (`approval_problems`);
 * packages/schema/test/approval-problems.json holds cases both must pass.
 */
export function approvalProblems(motion: Pick<MotionFile, "steps" | "groups">, proposal: Pick<Proposal, "cycle" | "allowed" | "groups">): string[] {
  const allowed = allowedIn(proposal.allowed, motion.steps);
  const now = new Map(proposal.cycle.map((found) => [found.id, found]));
  const saved = new Map(motion.groups.map((found) => [found.id, found]));
  const theirs = new Map(proposal.groups.map((found) => [found.id, found]));
  const problems: string[] = [];
  for (const found of motion.steps) {
    if (!found.approved || allowed.has(found.id)) continue;
    const other = now.get(found.id);
    const fields = other && [...changedFields(found, other), ...(found.do === "move" ? groupFields(saved.get(found.group), theirs.get(found.group)) : [])];
    if (!fields || fields.length > 0) problems.push(refusal(found.id, fields));
  }
  return problems;
}

/**
 * Your edit of a step, as the step to save: once its time, profile, `to` or what it moves differs
 * from `before`, the approval it kept from `before` goes. Moving only its start keeps it. An
 * approval given with the edit, such as approving a draft step that differs from the saved one,
 * stays.
 */
export function editStep(before: MotionStep | undefined, after: MotionStep): MotionStep {
  if (!before || !after.approved || stable(after.approved) !== stable(before.approved ?? null) || sameBeyondStart(before, after)) return after;
  const { approved: _, ...rest } = after;
  return rest;
}

/** Kinora's version of a draft step, keeping from the saved step what the draft leaves out: a move's profile, a run's station. */
function kinoraStep(found: CycleStep, saved: MotionStep | undefined): MotionStep {
  // A time you set stays yours when Kinora keeps it.
  const guess = !(saved && saved.time === found.time && !saved.guess);
  const set = { id: found.id, start: found.start, time: found.time, by: "kinora" as const, why: found.why, ...(guess && { guess: true }), ...(saved?.seeThrough && { seeThrough: saved.seeThrough }) };
  if (found.do === "move") return { ...set, do: "move", group: found.group, to: found.to, profile: found.profile ?? (saved?.do === "move" ? saved.profile : "smooth") };
  if (found.do === "pass") return { ...set, do: "pass", thing: found.thing, to: found.to, ...(found.at !== undefined && { at: found.at }) };
  const to = found.to ?? (saved?.do === "run" && saved.belt === found.belt ? saved.to : undefined);
  return { ...set, do: "run", belt: found.belt, ...(to !== undefined && { to }) };
}

/**
 * The motion as Kinora's proposal `id` would make it: everything it found, and its cycle. A step it
 * left as it was stays as saved, with your times, profile and approval; one whose start alone it
 * moved keeps its approval too. An approved step the proposal changes or leaves out without the
 * engineer's yes (`allowed`) stays as the engineer approved it, and so does the way, travel and pivot
 * of the group it moves: Kinora can't get past an approval.
 * Any other change is Kinora's, with its reason and a guessed time. Accept all saves this.
 */
export function mergeProposal(saved: MotionFile | null, id: string, proposal: Proposal): MotionFile {
  const before = new Map((saved?.steps ?? []).map((found) => [found.id, found]));
  const allowed = allowedIn(proposal.allowed, saved?.steps ?? []);
  const holds = (found: MotionStep) => found.approved !== undefined && !allowed.has(found.id);
  const steps = proposal.cycle.map((found): MotionStep => {
    const was = before.get(found.id);
    if (was && (sameBeyondStart(was, found) || holds(was))) return sameStart(was.start, found.start) ? was : { ...was, start: found.start };
    return kinoraStep(found, was);
  });
  const inDraft = new Set(proposal.cycle.map((found) => found.id));
  for (const found of saved?.steps ?? []) if (!inDraft.has(found.id) && holds(found)) steps.push(found);
  // A group a held step moves goes on as the engineer approved it: its way, travel and pivot, and the group itself if the proposal drops it.
  const kept = new Map((saved?.groups ?? []).filter((group) => steps.some((found) => found.do === "move" && found.group === group.id && holds(found))).map((group) => [group.id, group]));
  const groups = proposal.groups.map((group) => (kept.has(group.id) ? withShape(group, kept.get(group.id)!) : group));
  for (const [keptId, group] of kept) if (!groups.some((found) => found.id === keptId)) groups.push(group);
  return { format: 1, fromProposal: id, belts: proposal.belts, groups, stations: proposal.stations, steps, ...(saved?.target !== undefined && { target: saved.target }) };
}

/**
 * Kinora's newest proposal as the timeline plays it while it is not the one accepted: merged into
 * `saved` (see `mergeProposal`). Null when there is none, it is accepted, or a version was restored since (`past`): then `saved` plays.
 */
export const draftOf = (saved: MotionFile | null, newest: { id: string; proposal: Proposal; past?: boolean } | undefined): MotionFile | null =>
  newest && !newest.past && newest.id !== saved?.fromProposal ? mergeProposal(saved, newest.id, newest.proposal) : null;

/** `ours` with the things of `theirs` of the same key put in, and the rest of theirs after. */
const together = <T>(ours: readonly T[], theirs: readonly T[], key: (thing: T) => string) => {
  const mine = new Set(ours.map(key));
  return [...ours, ...theirs.filter((thing) => !mine.has(key(thing)))];
};

/** A step without its approval, to compare two steps for what they do. */
const unapproved = ({ approved: _, ...rest }: MotionStep) => JSON.stringify(rest);

/**
 * Takes the steps `ids` of Kinora's `draft` into the saved motion, approved by `approval` when it
 * is given: accepting step by step, where Accept all takes everything. A step that is approved
 * already keeps its approval. A step comes with the steps it waits for, unapproved. What moves comes
 * from the draft, with what the saved steps still need. Once every step of the draft is taken and none
 * is left that the draft drops, the motion is the draft's and no draft shows any more.
 */
export function acceptSteps(saved: MotionFile | null, draft: MotionFile, ids: readonly string[], approval?: Approval): MotionFile {
  const base = saved ?? EMPTY_MOTION;
  const has = new Set(base.steps.map((found) => found.id));
  // A step comes with the steps it waits for that the motion doesn't have yet, as they are in the draft.
  const inDraft = new Map(draft.steps.map((found) => [found.id, found]));
  const needed = new Set(ids);
  for (const id of needed) {
    const before = inDraft.get(id) && waitsFor(inDraft.get(id)!.start);
    if (before !== undefined && !has.has(before) && inDraft.has(before)) needed.add(before);
  }
  const taken = new Map(draft.steps.filter((found) => needed.has(found.id)).map((found) => [found.id, approval && ids.includes(found.id) && !found.approved ? { ...found, approved: approval } : found]));
  const steps = [...base.steps.map((found) => taken.get(found.id) ?? found), ...[...taken.values()].filter((found) => !has.has(found.id))];
  const next: MotionFile = {
    ...base,
    belts: together(draft.belts, base.belts, (belt) => belt.id),
    groups: together(draft.groups, base.groups, (group) => group.id),
    stations: together(draft.stations, base.stations, (station) => station.name),
    steps,
  };
  const byId = new Map(steps.map((found) => [found.id, found]));
  const settled = steps.length === draft.steps.length && draft.steps.every((found) => byId.has(found.id) && unapproved(byId.get(found.id)!) === unapproved(found));
  if (!settled) return next;
  return { ...next, fromProposal: draft.fromProposal, belts: draft.belts, groups: draft.groups, stations: draft.stations, steps: draft.steps.map((found) => byId.get(found.id)!) };
}

/** Where a group stands as a move starts, in mm or degrees: where its moves before left it, or where the drawing shows it. */
export function moveFrom(motion: Pick<MotionFile, "groups" | "steps">, times: ReadonlyMap<string, StepTime>, id: string): number {
  const step = motion.steps.find((found) => found.id === id);
  return step?.do === "move" ? standsAt(motion, times, step.group, times.get(id)?.start ?? 0) : 0;
}

/** Where `group` stands at `seconds`, in mm or degrees: where its last move that started before then goes, or where it starts the cycle. */
export function standsAt(motion: Pick<MotionFile, "groups" | "steps">, times: ReadonlyMap<string, StepTime>, group: string, seconds: number): number {
  const last = motion.steps
    .filter((found): found is Extract<MotionStep, { do: "move" }> => found.do === "move" && found.group === group && (times.get(found.id)?.start ?? Infinity) < seconds)
    .sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start)
    .at(-1);
  const found = motion.groups.find((other) => other.id === group);
  return last?.to ?? (found && found.kind !== "carried" ? startOfCycle(found) : 0);
}

/** Where a slide or turn stands as the cycle starts: its `startsAt`, or where the drawing shows it. */
export const startOfCycle = (group: { modelledAt: number; startsAt?: number }) => group.startsAt ?? group.modelledAt;

/** The steps that wait for `id`, one after another: a step can't start after or with any of them, or they would wait in a loop. */
export function waitingOn(steps: readonly Pick<MotionStep, "id" | "start">[], id: string): Set<string> {
  const found = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const step of steps) {
      const before = waitsFor(step.start);
      if (before !== undefined && found.has(before) && !found.has(step.id)) {
        found.add(step.id);
        grew = true;
      }
    }
  }
  return found;
}

/** A profile's shares of the time and how soft its ramps are, for a named one or your own. */
export const shares = (profile: MoveProfile): { speedUp: number; slowDown: number; soft: number } => (typeof profile === "string" ? PROFILES[profile] : { ...profile, soft: profile.soft ?? 0 });

/** The share of its time a move would take at top speed all the way: each ramp goes half as far as top speed would in its time. */
const topShare = (up: number, down: number) => 1 - up / 2 - down / 2;

/** A ramp's speed at `x` of its time (0 to 1), as a share of the top speed: a straight line, an S-curve, or between the two. */
const rampSpeed = (x: number, soft: number) => (1 - soft) * x + soft * x * x * (3 - 2 * x);
/** How far a ramp has gone by `x` of its time, as a share of its time at top speed: half of it at the end, however soft. */
const rampWay = (x: number, soft: number) => ((1 - soft) * x * x) / 2 + soft * (x ** 3 - x ** 4 / 2);

/**
 * How far along a move is, from 0 to 1, at `u` of its time (0 to 1): it speeds up, keeps its top
 * speed, then slows down, so it starts and ends at rest unless a share is 0.
 */
export function along(u: number, profile: MoveProfile): number {
  const { speedUp: up, slowDown: down, soft } = shares(profile);
  const at = Math.min(1, Math.max(0, u));
  const top = 1 / topShare(up, down);
  if (at < up) return top * up * rampWay(at / up, soft);
  if (at > 1 - down) return 1 - top * down * rampWay((1 - at) / down, soft);
  return top * (up / 2 + at - up);
}

/** A move's speed at `u` of its time (0 to 1), as a share of its top speed: the line a speed graph draws. */
export function speedAt(u: number, profile: MoveProfile): number {
  const { speedUp: up, slowDown: down, soft } = shares(profile);
  if (u < up) return rampSpeed(Math.max(0, u) / up, soft);
  if (u > 1 - down) return rampSpeed((1 - Math.min(1, u)) / down, soft);
  return 1;
}

/**
 * A move's top speed and how fast it speeds up at most, for its distance (mm or degrees) and time:
 * per second, and per second squared. A full S-curve speeds up half as fast again in its middle.
 */
export function moveSpeeds(distance: number, time: number, profile: MoveProfile): { top: number; speedUp: number } {
  const { speedUp: up, slowDown: down, soft } = shares(profile);
  const top = distance / time / topShare(up, down);
  return { top, speedUp: up === 0 ? 0 : (top / (up * time)) * (1 + soft / 2) };
}

/** The time a move of `distance` (mm or degrees) takes at the top speed `top` (per second): `moveSpeeds` the other way round. */
export function moveTime(distance: number, top: number, profile: MoveProfile): number {
  const { speedUp: up, slowDown: down } = shares(profile);
  return distance / top / topShare(up, down);
}

/**
 * The changes for the one change path that make each step of `steps` what it is after, and each
 * group or belt of `groups` set as its hold is after, on `motion`'s groups and belts.
 */
export function changesOf(motion: Pick<MotionFile, "belts" | "groups" | "stations">, steps: readonly ChangedStep[], groups: readonly ChangedGroup[] = []): MotionChange[] {
  const changes = steps.map(({ id, before, after }): MotionChange => (after === null ? { change: "remove", id } : before === null ? { change: "add", step: after } : { change: "step", step: after }));
  if (groups.length === 0) return changes;
  const after = new Map(groups.map((found) => [found.id, found.after]));
  const held = motion.groups.map((found) => (after.has(found.id) ? withFields(found, after.get(found.id)!) : found));
  const belts = motion.belts.map((found) => (after.has(found.id) ? withFields(found, after.get(found.id)!) : found));
  return [...changes, { change: "found", belts, groups: held, stations: motion.stations }];
}

/** The fields of a group or belt that a change of Kinora's may set, each kind its own. */
const HOLD_FIELDS = { slide: ["on", "carries", "startsAt", "pinnedTo"], turn: ["on", "carries", "startsAt", "pinnedTo", "spins", "drivenBy"], carried: ["on", "copies"], belt: ["on", "speed"] } as const;
const holdKind = (found: Group | Belt) => ("kind" in found ? found.kind : "belt");

/**
 * What a change of Kinora's may set on a group or belt, as it is now (see `GroupHold`): what it is
 * mounted on, and for each kind its own fields.
 */
export const holdOf = (found: Group | Belt): GroupHold => {
  const own = found as Record<string, unknown>;
  return Object.fromEntries(HOLD_FIELDS[holdKind(found)].flatMap((key) => (own[key] === undefined ? [] : [[key, own[key]]]))) as GroupHold;
};

/** `found` with its hold fields set as `hold` says, those left out cleared, and as it was in all else. */
function withFields<T extends Group | Belt>(found: T, hold: GroupHold): T {
  const fields: readonly string[] = HOLD_FIELDS[holdKind(found)];
  const rest = Object.fromEntries(Object.entries(found).filter(([key]) => !fields.includes(key)));
  const set = Object.fromEntries(Object.entries(hold).filter(([key, value]) => fields.includes(key) && value !== undefined));
  return { ...rest, ...set } as T;
}

/** JSON with every object's keys in order, so two steps compare the same however they were built or read. */
const stable = (value: unknown): string => JSON.stringify(value, (_, inner: unknown) => (inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b))) : inner));

/** True when two saved values hold the same, whatever the order of their keys. */
export const sameContents = (a: unknown, b: unknown) => stable(a) === stable(b);

/**
 * A short fingerprint of a motion, the same for the same motion whatever the order of its keys. A
 * window's save names the motion it was made on with it, so a save made on an old copy is refused
 * (no file counts as `EMPTY_MOTION`).
 */
export function motionStamp(motion: MotionFile | null): string {
  const text = stable(motion ?? EMPTY_MOTION);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** True when two steps, or two missing steps, are the same. */
export const sameStep = (a: MotionStep | null | undefined, b: MotionStep | null | undefined) => stable(a ?? null) === stable(b ?? null);

/** True when two of Kinora's changes, as `kinoraChange` gives them, touch the same steps and groups, from the same and to the same. */
export const sameKinoraChange = (a: { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[] }, b: { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[] }) =>
  stable([a.steps, a.groups]) === stable([b.steps, b.groups]);

/** True when two holds mount and carry alike. */
const sameHold = (a: GroupHold, b: GroupHold) => stable(a) === stable(b);

/** The group or belt named `id`, if there is one. */
const holderNamed = (motion: Pick<MotionFile, "belts" | "groups">, id: string): Group | Belt | undefined => motion.groups.find((found) => found.id === id) ?? motion.belts.find((found) => found.id === id);

/**
 * Kinora's change, as the tool box hands it in, made on the saved motion: the changes for the one
 * change path, and each step and each group or belt before and after, for the chat's change card
 * and its Undo. A group changes only what it is mounted on and what it carries, a belt only what it
 * is mounted on. A step whose
 * start alone moves keeps who set it and its approval; any other step Kinora sets is its own, with its
 * reason and a guessed time, and keeps the parts that turn see-through for it. Parts to turn
 * see-through come as a proposal on the step, until the engineer accepts them. Throws, in words
 * Kinora can act on, for a step that isn't there or an approved step changed without the engineer's
 * yes (`allowed`), as `approvalProblems` says it. That the result fits together is checked when it is
 * saved.
 */
export function kinoraChange(saved: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, change: ToolboxChange): { changes: MotionChange[]; steps: ChangedStep[]; groups: ChangedGroup[] } {
  const byId = new Map(saved.steps.map((found) => [found.id, found]));
  const allowed = allowedIn(change.allowed, saved.steps);
  const steps: ChangedStep[] = [];
  if (change.seeThrough) {
    const { step: id, parts } = change.seeThrough;
    const was = byId.get(id);
    if (!was) throw new Error(`There is no step "${id}" on the timeline.`);
    steps.push({ id, before: was, after: { ...was, seeThrough: { parts, why: change.why, accepted: false } } });
  }
  for (const { id, step } of change.steps ?? []) {
    const was = byId.get(id);
    if (step === null) {
      if (!was) throw new Error(`There is no step "${id}" to remove.`);
      if (was.approved && !allowed.has(id)) throw new Error(refusal(id));
      steps.push({ id, before: was, after: null });
      continue;
    }
    if (step.id !== id) throw new Error(`The step "${step.id}" was handed in as "${id}".`);
    const fields = was ? changedFields(was, step) : [];
    if (was?.approved && fields.length > 0 && !allowed.has(id)) throw new Error(refusal(id, fields));
    const after = was && fields.length === 0 ? { ...was, start: step.start } : kinoraStep(step, was);
    steps.push({ id, before: was ?? null, after });
  }
  const made = steps.filter((found) => !sameStep(found.before, found.after));
  const groups: ChangedGroup[] = [];
  for (const { id, ...hold } of change.groups ?? []) {
    const was = holderNamed(saved, id);
    if (!was) throw new Error(`There is no group or belt "${id}".`);
    const kind = holdKind(was);
    const fields: readonly string[] = HOLD_FIELDS[kind];
    const wrong = Object.keys(hold).find((key) => !fields.includes(key));
    if (wrong) throw new Error(`"${id}" is ${kind === "belt" ? "a belt" : kind === "carried" ? "a carried thing" : `a ${kind}`}, so "${wrong}" can't be set on it. It takes ${either(fields.map((key) => `"${key}"`))}.`);
    const before = holdOf(was);
    if (!sameHold(before, hold)) groups.push({ id, before, after: hold });
  }
  return { changes: changesOf(saved, made, groups), steps: made, groups };
}

/**
 * The changes that take back Kinora's changes `made` and `groups`, oldest first, from `motion` as it
 * is now: each step they touched goes back to how it was before the first of them, a step they added
 * goes, a step they took away comes back, and each group is mounted and carries as it did before.
 * `clashes` names each step or group that changed since, or between two of the changes, by the
 * engineer or anyone: then nothing may be undone, so their own edits are never lost.
 */
export function undoChanges(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, made: readonly ChangedStep[], groups: readonly ChangedGroup[] = []): { changes: MotionChange[]; clashes: string[] } {
  const first = new Map<string, MotionStep | null>();
  const last = new Map<string, MotionStep | null>();
  const between = new Set<string>();
  for (const found of made) {
    if (!first.has(found.id)) first.set(found.id, found.before);
    else if (!sameStep(last.get(found.id), found.before)) between.add(found.id);
    last.set(found.id, found.after);
  }
  const now = new Map(motion.steps.map((found) => [found.id, found]));
  const back: ChangedStep[] = [];
  const clashes: string[] = [];
  for (const [id, before] of first) {
    const current = now.get(id) ?? null;
    if (between.has(id) || !sameStep(last.get(id), current)) clashes.push(id);
    else if (!sameStep(before, current)) back.push({ id, before: current, after: before });
  }
  const held = new Map<string, { before: GroupHold; after: GroupHold }>();
  const groupsBetween = new Set<string>();
  for (const found of groups) {
    const earlier = held.get(found.id);
    if (earlier && !sameHold(earlier.after, found.before)) groupsBetween.add(found.id);
    held.set(found.id, { before: earlier?.before ?? found.before, after: found.after });
  }
  const backGroups: ChangedGroup[] = [];
  for (const [id, { before, after }] of held) {
    const found = holderNamed(motion, id);
    const current = found ? holdOf(found) : undefined;
    if (groupsBetween.has(id) || !current || !sameHold(after, current)) clashes.push(id);
    else if (!sameHold(before, current)) backGroups.push({ id, before: current, after: before });
  }
  return { changes: clashes.length > 0 ? [] : changesOf(motion, back, backGroups), clashes };
}
