import { type Said, say } from "@kinemate/words";
import { z } from "zod";
import { madeFrom, Vector } from "./cache.ts";
import { CycleId, FIRST_CYCLE } from "./cycle-id.ts";
import { pinLoops, turnsRound } from "./linkage.ts";
import { ChangedHides, ChangedShot, HiddenParts, ShotEdit, ShotId, SHOTS_MAX, SuggestedTour, SuggestedViews, TourId, TourShot } from "./look.ts";
import { Person } from "./person.ts";
import { Side, Up } from "./placement.ts";
import type { PlayedGroup } from "./playback.ts";
import { isClaude, ProviderKind } from "./provider.ts";
import { RevisionId } from "./revision.ts";
import { addProblem } from "./said.ts";

export { pinLoops, turnsRound } from "./linkage.ts";

// An AI run: Claude looks at a module's part list through Kinemate's tool box, asks the engineer
// when it is unsure, and hands in a proposal of what moves. The tool box is in Python, so the
// shapes it checks against get JSON Schema copies (see json-schemas.ts). See docs/ai-runs.md.

/** A part's path, as tree.json and parts.json name it. */
const PartPath = z.string().min(1);
/** A short name Claude gives a belt, a moving group or a step, such as "stop1". */
const Id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(40);
/** Seconds, more than none. */
const Seconds = z.number().positive().finite();
/** A direction in the drawing's own axes. Any length but zero. */
const Direction = Vector.refine((v) => v.some((x) => x !== 0), "A direction can't be zero.");

/** How sure Claude is of something, with the reason in `evidence`. */
export const Sure = z.enum(["high", "medium", "low"]);
export type Sure = z.infer<typeof Sure>;

/** What every finding carries: a name for people, the parts, and why Claude thinks so. */
const finding = { id: Id, name: z.string().min(1), parts: z.array(PartPath).min(1), evidence: z.string().min(1), sure: Sure };

/**
 * A belt: its parts, the way it carries things, and the height of its top, in mm along the up axis,
 * all as drawn. A belt mounted `on` a slide or turn, such as a short conveyor on a lift, moves with
 * it, and so does what it carries. With a `speed` in mm/s, a run carries each thing at that speed
 * and the thing stops where it reaches its station, as on a real belt; without one, each thing
 * takes the whole run to reach its station.
 */
export const Belt = z.object({ ...finding, direction: Direction, surface: z.number().finite(), on: Id.optional(), speed: z.number().positive().finite().optional() });
export type Belt = z.infer<typeof Belt>;

/** Where a carried thing rests when nothing that moves holds it: it stays where it is. */
export const GROUND = "ground";
/** Where a carried thing is while it is out of the machine: out of sight. */
export const AWAY = "away";

/**
 * How a slide or turn carries what it reaches: it `lifts` it and brings it back, as a pop-up under a
 * pallet does, or `pushes` it and leaves it there, as a pusher or an ejector does.
 */
export const CarryWay = z.enum(["lifts", "pushes"]);
export type CarryWay = z.infer<typeof CarryWay>;

/**
 * A slide or turn that carries what stands on it, past `from` on its travel (mm or degrees). One
 * that lifts (the default, `way` left out): a pop-up that meets its pallet 10 mm up lifts it from
 * there, and on its way back leaves it at 10 mm on what held it before, such as the belt, and goes
 * on alone. One that pushes takes the thing at `from` on its way out, keeps it while it goes further
 * out, and lets it go where it is the moment it starts back.
 */
export const Carries = z.object({ from: z.number().min(0), way: CarryWay.optional() });
export type Carries = z.infer<typeof Carries>;

/**
 * A pin that joins a slide or turn to another at one point, `at` in mm as drawn, such as a
 * cylinder's rod end on its lever. It closes a loop of three slides and turns that move in one
 * plane: steps move one of them, and the pin moves the other two (see linkage.ts).
 */
export const PinnedTo = z.object({ group: Id, at: Vector });
export type PinnedTo = z.infer<typeof PinnedTo>;

/**
 * What a slide and a turn share: where the drawing shows it, where it stands as the cycle starts
 * (`startsAt`, where the drawing shows it when left out), the group it is mounted on, what it
 * carries, and the group it is pinned to.
 */
const mover = { travel: z.number().positive(), modelledAt: z.number().min(0), startsAt: z.number().min(0).optional(), on: Id.optional(), carries: Carries.optional(), pinnedTo: PinnedTo.optional() };

/**
 * A turn that follows a belt, such as the belt's drive pulley: it turns 360 degrees for each
 * `diameter` × π mm the belt runs, so it never needs steps of its own. The belt needs a speed.
 */
export const DrivenBy = z.object({ belt: Id, diameter: z.number().positive().finite() });
export type DrivenBy = z.infer<typeof DrivenBy>;

/**
 * One more of a carried thing, such as a fourth pallet the drawing doesn't show: the same parts,
 * drawn again with its middle at the station `at`, and held by `on` as the cycle starts (what holds
 * the thing it copies when left out). Steps name it by its own `id`, as any carried thing.
 */
export const CarriedCopy = z.object({ id: Id, name: z.string().min(1).optional(), at: z.string().min(1), on: Id.optional() });
export type CarriedCopy = z.infer<typeof CarriedCopy>;

/**
 * Parts that move together. A slide moves along `axis` by up to `travel` mm; a turn turns about
 * `axis` through `origin` by up to `travel` degrees. `modelledAt` is where the drawing shows it,
 * from 0 to `travel`. A turn that `spins`, such as an index table or a pulley, has no end stop: its
 * moves may go past `travel`, round and round. One `drivenBy` a belt turns with it and has no steps.
 * A slide or turn mounted `on` another one moves with it, such as a gripper on its lift. One
 * `pinnedTo` another closes a loop that its steps and the pin move together. A carried group is
 * one thing the machine carries, such as one pallet: it starts `on` a belt, a slide or turn, or
 * another carried thing (a workpiece on its pallet), or on the ground when left out, and who holds
 * it changes as the cycle plays (see places.ts). Its `copies` are more of the same thing that the
 * drawing doesn't show.
 */
export const Group = z.discriminatedUnion("kind", [
  z.object({ ...finding, kind: z.literal("slide"), axis: Direction, ...mover }),
  z.object({ ...finding, kind: z.literal("turn"), axis: Direction, origin: Vector, ...mover, spins: z.literal(true).optional(), drivenBy: DrivenBy.optional() }),
  z.object({ ...finding, kind: z.literal("carried"), on: Id.optional(), copies: z.array(CarriedCopy).optional() }),
]);
export type Group = z.infer<typeof Group>;

/** A place where what is carried stops, such as a station a pallet stops at: the centre of the stopped pallet, in mm. */
export const Station = z.object({ name: z.string().min(1), at: Vector });
export type Station = z.infer<typeof Station>;

/** When a step starts: at the start of the cycle, or after another step ends, or with it, then `wait` seconds. */
export const Start = z.union([
  z.object({ first: z.literal(true), wait: z.number().min(0).optional() }).strict(),
  z.object({ after: Id, wait: z.number().min(0).optional() }).strict(),
  z.object({ with: Id, wait: z.number().min(0).optional() }).strict(),
]);
export type Start = z.infer<typeof Start>;

const step = { id: Id, start: Start, time: Seconds, why: z.string().min(1) };

/** A share of a move's time, from 0 to 1. */
const Share = z.number().min(0).max(1);

/**
 * How a move speeds up and slows down: a named one, or your own, as the share of its time spent
 * speeding up and the share spent slowing down. In between it goes at its top speed. `soft` rounds
 * both ramps: 0, or left out, is a straight ramp, and 1 a full S-curve, as a servo drive makes, which
 * starts and ends each ramp gently. A soft ramp takes the same time and reaches the same top speed.
 */
export const MoveProfile = z.union([
  z.enum(["air", "smooth", "even"]),
  z.object({ speedUp: Share, slowDown: Share, soft: Share.optional() }).refine((own) => own.speedUp + own.slowDown <= 1, "Speeding up and slowing down can't take more than the whole move."),
]);
export type MoveProfile = z.infer<typeof MoveProfile>;

/**
 * A carried thing passes to a new holder as the step starts: a belt, a slide or turn, or another
 * carried thing by its id, the ground, or away. It keeps its place, unless `at` names the station it shows up at, as a thing
 * coming back from away does. The step's time is how long it fades out or in.
 */
const pass = { do: z.literal("pass"), thing: Id, to: Id, at: z.string().min(1).optional() };

/**
 * One step of the machine's cycle, as Claude drafts it. A group moves to `to` (mm or degrees from
 * its start), a belt runs, to the station `to` when it names one, or a carried thing passes to a
 * new holder. Every time is Claude's guess until the engineer changes it. A move keeps the profile
 * it has on the timeline when Kinora leaves `profile` out, and a run its station.
 */
export const CycleStep = z.discriminatedUnion("do", [
  z.object({ ...step, do: z.literal("move"), group: Id, to: z.number().min(0), profile: MoveProfile.optional() }),
  z.object({ ...step, do: z.literal("run"), belt: Id, to: z.string().min(1).optional() }),
  z.object({ ...step, ...pass }),
]);
export type CycleStep = z.infer<typeof CycleStep>;

/** Who set a step last. */
export const SetBy = z.enum(["you", "kinora"]);
export type SetBy = z.infer<typeof SetBy>;

/**
 * The engineer checked a step and keeps it: who (the name they show) and when. Kinora may still move
 * its start, but changing its time, profile or how far it goes needs the engineer's yes first, and
 * an edit of yours to any of these takes the approval away.
 */
export const Approval = z.object({ by: z.string().min(1), at: z.iso.datetime() });
export type Approval = z.infer<typeof Approval>;

/**
 * The engineer's yes to change an approved step: its `id`, and `at`, when the approval they saw was
 * given. A step approved again since has another `at`, so the yes no longer counts for it.
 */
export const Allowance = z.object({ id: Id, at: z.iso.datetime() });
export type Allowance = z.infer<typeof Allowance>;

/** The approved steps the engineer let Kinora change. A plain id, as older files have it, names no approval, so it counts for none (`allowedIn`). */
const Allowed = z.array(z.union([Allowance, Id]));

/**
 * Parts that turn see-through while a step plays, so its move can be seen, such as a guard over a
 * pop-up: Kinora names them with a reason, and they stay a proposal until the engineer accepts them.
 */
export const StepSeeThrough = z.object({ parts: z.array(PartPath).min(1), why: z.string().min(1), accepted: z.boolean() });
export type StepSeeThrough = z.infer<typeof StepSeeThrough>;

const motionStep = {
  id: Id,
  start: Start,
  time: Seconds,
  by: SetBy,
  /** Why Kinora set it so. Left out for your own steps. */
  why: z.string().min(1).optional(),
  /** The time is Kinora's guess, until you change or confirm it. */
  guess: z.boolean().optional(),
  /** Left out until the engineer approves the step. */
  approved: Approval.optional(),
  /** Left out while nothing turns see-through for it. */
  seeThrough: StepSeeThrough.optional(),
};

/**
 * One step of the cycle in motion.json: a group moves to `to` (mm or degrees from its start) with a
 * motion profile, a belt runs, carrying what is on it to the station `to` when it names one, or a
 * carried thing passes to a new holder. It lives here, not in motion.ts, because a run's change
 * events carry steps too.
 */
export const MotionStep = z.discriminatedUnion("do", [
  z.object({ ...motionStep, do: z.literal("move"), group: Id, to: z.number().min(0), profile: MoveProfile }),
  z.object({ ...motionStep, do: z.literal("run"), belt: Id, to: z.string().min(1).optional() }),
  z.object({ ...motionStep, ...pass }),
]);
export type MotionStep = z.infer<typeof MotionStep>;

/** One step a change of Kinora's touched: as it was, and as it is after. Null for a step that wasn't there yet, or is gone. */
export const ChangedStep = z.object({ id: Id, before: MotionStep.nullable(), after: MotionStep.nullable() });
export type ChangedStep = z.infer<typeof ChangedStep>;

/**
 * What a change of Kinora's may set on a group or a belt, and nothing else: what it is mounted on
 * (for a carried thing, who holds it as the cycle starts); for a slide or turn what it carries and
 * where it starts the cycle and what it is pinned to; for a turn whether it spins and the belt it
 * follows; for a carried thing its copies; for a belt its speed. Left out for none.
 */
export const GroupHold = z.object({
  on: Id.optional(),
  carries: Carries.optional(),
  startsAt: z.number().min(0).optional(),
  spins: z.literal(true).optional(),
  drivenBy: DrivenBy.optional(),
  pinnedTo: PinnedTo.optional(),
  copies: z.array(CarriedCopy).optional(),
  speed: z.number().positive().finite().optional(),
});
export type GroupHold = z.infer<typeof GroupHold>;

/**
 * One group or belt a change of Kinora's touched: what it was mounted on and what it carried, and
 * the same after. A change's `groups` list holds belts this way too.
 */
export const ChangedGroup = z.object({ id: Id, before: GroupHold, after: GroupHold });
export type ChangedGroup = z.infer<typeof ChangedGroup>;

/**
 * What Claude hands in through `submit_proposal` or a step tool: what moves, and a draft of the
 * cycle. In the drawing's own axes, in mm. `allowed` names the approved steps the engineer let
 * Kinora change in it, each with the approval they saw: only the tool box writes it, never Claude
 * (see docs/motion.md).
 */
export const Proposal = z
  .object({
    belts: z.array(Belt),
    groups: z.array(Group),
    stations: z.array(Station),
    cycle: z.array(CycleStep),
    allowed: Allowed.optional(),
  })
  .superRefine((proposal, context) => {
    for (const said of proposalProblems(proposal)) addProblem(context, said);
  });
export type Proposal = z.infer<typeof Proposal>;

/**
 * What doesn't fit together inside a proposal, for Kinora or the engineer to fix: a name used
 * twice, a step, a mount or a carried group that points at nothing, a move past its travel, groups
 * mounted or carried things held in a loop, steps that wait for each other in a loop, or two moves
 * of one group at the same time. That every part exists is checked
 * against the part list, by the tool box.
 */
export function proposalProblems(proposal: { belts: Pick<Belt, "id" | "on" | "speed">[]; groups: Group[]; stations?: Pick<Station, "name">[]; cycle: LinkedStep[] }): Said[] {
  const problems: Said[] = [];
  const copies = proposal.groups.flatMap((group) => (group.kind === "carried" ? (group.copies ?? []).map((copy) => ({ ...copy, of: group.id })) : []));
  const seenIds = new Set<string>();
  const twice = new Set<string>();
  for (const { id } of [...proposal.belts, ...proposal.groups, ...copies, ...proposal.cycle]) {
    if (seenIds.has(id)) twice.add(id);
    else seenIds.add(id);
  }
  for (const id of twice) problems.push(say("motion.problems.nameTwice", { name: id }));
  for (const { id } of [...proposal.belts, ...proposal.groups, ...copies].filter(({ id }) => id === GROUND || id === AWAY)) problems.push(say("motion.problems.nameKept", { name: id }));
  const belts = new Map(proposal.belts.map((belt) => [belt.id, belt]));
  const movers = new Map(proposal.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const])));
  const things = new Set([...proposal.groups.flatMap((group) => (group.kind === "carried" ? [group.id] : [])), ...copies.map((copy) => copy.id)]);
  const stations = proposal.stations && new Set(proposal.stations.map((station) => station.name));
  const holdsThings = (on: string) => belts.has(on) || movers.has(on) || things.has(on);
  for (const group of proposal.groups) {
    if (group.kind === "carried") {
      if (group.on === group.id) problems.push(say("motion.problems.holdsItself", { thing: group.id }));
      else if (group.on !== undefined && !holdsThings(group.on)) problems.push(say("motion.problems.ridesOnNothing", { thing: group.id, on: group.on }));
      continue;
    }
    if (group.modelledAt > group.travel) problems.push(say("motion.problems.drawnPastTravel", { group: group.id, at: group.modelledAt, travel: group.travel }));
    if (group.startsAt !== undefined && group.startsAt > group.travel && !turnsRound(group)) problems.push(say("motion.problems.startsPastTravel", { group: group.id, at: group.startsAt, travel: group.travel }));
    if (group.carries && group.carries.from > group.travel) problems.push(say("motion.problems.carriesPastTravel", { group: group.id, at: group.carries.from, travel: group.travel }));
    if (group.on !== undefined && !movers.has(group.on)) problems.push(say("motion.problems.mountedOnNothing", { group: group.id, on: group.on }));
    if (group.kind === "turn" && group.drivenBy) {
      const belt = belts.get(group.drivenBy.belt);
      if (!belt) problems.push(say("motion.problems.turnsWithNoBelt", { group: group.id, belt: group.drivenBy.belt }));
      else if (belt.speed === undefined) problems.push(say("motion.problems.beltHasNoSpeed", { group: group.id, belt: belt.id }));
    }
  }
  for (const copy of copies) {
    if (stations && !stations.has(copy.at)) problems.push(say("motion.problems.copyAtNoStation", { copy: copy.id, of: copy.of, station: copy.at }));
    if (copy.on === copy.id) problems.push(say("motion.problems.holdsItself", { thing: copy.id }));
    else if (copy.on !== undefined && !holdsThings(copy.on)) problems.push(say("motion.problems.ridesOnNothing", { thing: copy.id, on: copy.on }));
  }
  for (const belt of proposal.belts) if (belt.on !== undefined && !movers.has(belt.on)) problems.push(say("motion.problems.mountedOnNothing", { group: belt.id, on: belt.on }));
  const mounted = mountLoop(movers);
  if (mounted) problems.push(say("motion.problems.mountLoop", { loop: mounted.join(" → ") }));
  const holding = holdLoop(proposal.groups);
  const driven = new Set(proposal.groups.flatMap((group) => (group.kind === "turn" && group.drivenBy ? [group.id] : [])));
  if (holding) problems.push(say("motion.problems.holdLoop", { loop: holding.join(" → ") }));
  if (!mounted) problems.push(...pinLoops(movers, new Set(proposal.cycle.flatMap((found) => (found.do === "move" ? [found.group] : [])))).problems);
  const steps = new Map(proposal.cycle.map((found) => [found.id, found]));
  for (const found of proposal.cycle) {
    if (found.do === "run" && !belts.has(found.belt)) problems.push(say("motion.problems.runsNoBelt", { step: found.id, belt: found.belt }));
    if (found.do === "run" && found.to !== undefined && stations && !stations.has(found.to)) problems.push(say("motion.problems.runsToNoStation", { step: found.id, station: found.to }));
    if (found.do === "move") {
      const group = movers.get(found.group);
      if (group === undefined) problems.push(say("motion.problems.movesNothing", { step: found.id, group: found.group }));
      else if (driven.has(group.id)) problems.push(say("motion.problems.movesDriven", { step: found.id, group: group.id }));
      else if (found.to > group.travel && !(group.kind === "turn" && group.spins)) problems.push(say("motion.problems.movesPastTravel", { step: found.id, group: found.group, to: found.to, travel: group.travel }));
    }
    if (found.do === "pass") {
      if (!things.has(found.thing)) problems.push(say("motion.problems.passesNothing", { step: found.id, thing: found.thing }));
      if (found.to === found.thing) problems.push(say("motion.problems.passesToItself", { step: found.id, thing: found.thing }));
      else if (found.to !== GROUND && found.to !== AWAY && !holdsThings(found.to)) problems.push(say("motion.problems.passesToNothing", { step: found.id, thing: found.thing, to: found.to, ground: GROUND, away: AWAY }));
      if (found.at !== undefined && stations && !stations.has(found.at)) problems.push(say("motion.problems.putsAtNoStation", { step: found.id, thing: found.thing, station: found.at }));
    }
    const before = waitsFor(found.start);
    if (before !== undefined && !steps.has(before)) problems.push(say("motion.problems.waitsForNothing", { step: found.id, before }));
  }
  const loop = waitingLoop(proposal.cycle);
  if (loop) problems.push(say("motion.problems.waitLoop", { loop: loop.join(" → ") }));
  else problems.push(...movesAtOnce(proposal.cycle));
  return problems;
}

/** A little time, in seconds, so a move that starts as another ends doesn't count as at the same time. */
const AT_ONCE = 1e-9;

/** Two moves of one group at the same time, in the cycle's order: the group can't go two ways at once. Other groups may move together. */
function movesAtOnce(cycle: readonly LinkedStep[]): Said[] {
  const { times } = timing(cycle);
  type TimedMove = { id: string; order: number; start: number; end: number };
  const byGroup = new Map<string, TimedMove[]>();
  for (const [order, found] of cycle.entries()) {
    if (found.do !== "move") continue;
    const { start, end } = times.get(found.id)!;
    const list = byGroup.get(found.group);
    const item = { id: found.id, order, start, end };
    if (list) list.push(item);
    else byGroup.set(found.group, [item]);
  }
  const pairs: { first: number; second: number; one: string; other: string; group: string }[] = [];
  for (const [group, moves] of byGroup) {
    if (moves.length < 2) continue;
    moves.sort((a, b) => a.start - b.start || a.order - b.order);
    let active: TimedMove[] = [];
    for (const current of moves) {
      active = active.filter((prev) => current.start < prev.end - AT_ONCE);
      for (const prev of active) {
        if (prev.start < current.end - AT_ONCE) {
          const [a, b] = prev.order < current.order ? [prev, current] : [current, prev];
          pairs.push({ first: a.order, second: b.order, one: a.id, other: b.id, group });
        }
      }
      active.push(current);
    }
  }
  pairs.sort((a, b) => a.first - b.first || a.second - b.second);
  return pairs.map(({ one, other, group }) => say("motion.problems.movesAtOnce", { one, other, group }));
}

/** What the checks need of a step: its name, its start rule, its time, and what it moves, runs or passes. The motion file's steps have these too. */
type LinkedStep = { id: string; start: Start; time: number } & ({ do: "move"; group: string; to: number } | { do: "run"; belt: string; to?: string } | { do: "pass"; thing: string; to: string; at?: string });

/** A loop in `before`, which gives what each name points at, as the names around it, or undefined. */
function loopIn(before: ReadonlyMap<string, string | undefined>): string[] | undefined {
  const safe = new Set<string>();
  for (const first of before.keys()) {
    if (safe.has(first)) continue;
    const seen: string[] = [];
    const index = new Map<string, number>();
    for (let at: string | undefined = first; at !== undefined && !safe.has(at); at = before.get(at)) {
      const start = index.get(at);
      if (start !== undefined) return [...seen.slice(start), at];
      index.set(at, seen.length);
      seen.push(at);
    }
    for (const name of seen) safe.add(name);
  }
  return undefined;
}

/** A loop of groups mounted on each other, or undefined. */
const mountLoop = (movers: ReadonlyMap<string, { on?: string }>) => loopIn(new Map([...movers].map(([id, group]) => [id, group.on])));

/** A loop of carried things that hold each other as the cycle starts, or undefined. A thing on itself is a problem of its own. */
const holdLoop = (groups: readonly Group[]) => loopIn(new Map(carriedThings(groups).map((thing) => [thing.id, thing.on === thing.id ? undefined : thing.on] as const)));

/**
 * Every carried thing of `groups`: each carried group, then its copies, each with the parts and the
 * name of the thing it copies (`copyOf`), the station it starts at, and what holds it as the cycle
 * starts: its own `on`, or the one of the thing it copies.
 */
export function carriedThings(groups: readonly PlayedGroup[]): { id: string; name: string; parts: readonly string[]; on?: string; copyOf?: string; at?: string }[] {
  return groups.flatMap((group) => {
    if (group.kind !== "carried") return [];
    const own = { id: group.id, name: group.name, parts: group.parts, ...(group.on !== undefined && { on: group.on }) };
    const copies = (group.copies ?? []).map((copy, at) => {
      const on = copy.on ?? group.on;
      return { id: copy.id, name: copy.name ?? `${group.name} (copy ${at + 1})`, parts: group.parts, copyOf: group.id, at: copy.at, ...(on !== undefined && { on }) };
    });
    return [own, ...copies];
  });
}

/** The step a start waits for, if any. */
export const waitsFor = (start: Start): string | undefined => ("after" in start ? start.after : "with" in start ? start.with : undefined);

/** When a step starts and ends, in seconds from the start of the cycle. */
export type StepTime = { start: number; end: number };

/** The cycle worked out: each step's time, the cycle time, and the longest chain, the step ids that decide the cycle time, first to last. */
export type Timing = { times: Map<string, StepTime>; cycle: number; chain: string[] };

/**
 * When each step starts and ends. A first step starts at 0 plus its wait; an "after" step when the
 * step it waits for ends, a "with" step when that one starts, plus its wait. A rule that points at no step counts
 * as first, and a loop is cut where it closes: `motionProblems` reports both.
 */
export function timing(steps: readonly Pick<MotionStep, "id" | "start" | "time">[]): Timing {
  const byId = new Map(steps.map((found) => [found.id, found]));
  const times = new Map<string, StepTime>();
  const busy = new Set<string>();
  const timeOf = (id: string): StepTime => {
    const known = times.get(id);
    if (known) return known;
    const found = byId.get(id)!;
    busy.add(id);
    const { start } = found;
    const before = waitsFor(start);
    const wait = "wait" in start ? (start.wait ?? 0) : 0;
    let at = "first" in start ? wait : 0;
    if (before !== undefined && byId.has(before) && !busy.has(before)) {
      const other = timeOf(before);
      at = ("after" in start ? other.end : other.start) + wait;
    }
    busy.delete(id);
    const time = { start: at, end: at + found.time };
    times.set(id, time);
    return time;
  };
  for (const found of steps) timeOf(found.id);
  const last = steps.reduce<string | undefined>((best, found) => (best === undefined || times.get(found.id)!.end > times.get(best)!.end ? found.id : best), undefined);
  return { times, cycle: last === undefined ? 0 : times.get(last)!.end, chain: last === undefined ? [] : chainTo(last, byId) };
}

/**
 * The steps whose times add up to the end of `last`: walking back, an "after" step brings in the
 * step it waits for; a "with" step starts with another, so the chain goes on from that step's own
 * rule without it.
 */
function chainTo(last: string, byId: Map<string, Pick<MotionStep, "id" | "start">>): string[] {
  const chain = [last];
  const seen = new Set(chain);
  for (let at = byId.get(last)!.start; ; ) {
    const before = waitsFor(at);
    const found = before === undefined ? undefined : byId.get(before);
    if (!found || seen.has(found.id)) return chain.reverse();
    seen.add(found.id);
    if ("after" in at) chain.push(found.id);
    at = found.start;
  }
}

/** A loop of steps that wait for each other, as the step names around it, or undefined. */
const waitingLoop = (cycle: LinkedStep[]) => loopIn(new Map(cycle.map((found) => [found.id, waitsFor(found.start)])));

/** A proposal's folder name in <module>/proposals/, such as "p001". */
export const ProposalId = z.string().regex(/^p\d{3,}$/);

/** Tokens Claude read and wrote. Cache reads cost about a tenth of new input. */
export const Tokens = z.object({
  in: z.int().nonnegative(),
  out: z.int().nonnegative(),
  cacheRead: z.int().nonnegative(),
  cacheWrite: z.int().nonnegative(),
});
export type Tokens = z.infer<typeof Tokens>;

/**
 * What a run cost. `usdExact` is false while the run goes on, or when it ended before the program
 * said its cost, such as after Stop, or when the program never says one (Codex, Gemini CLI): then the
 * US dollars are Kinemate's estimate from the tokens. `unpriced` is set when Kinemate has no price
 * for a model the run used, so the cost is unknown: `usd` is then 0 and means nothing.
 */
export const RunCost = z.object({ tokens: Tokens, usd: z.number().nonnegative(), usdExact: z.boolean(), unpriced: z.literal(true).optional() });
export type RunCost = z.infer<typeof RunCost>;

/** What a run cost in US dollars, without its tokens: how sure it is, and `unpriced` when it is unknown. */
export type RunPrice = Pick<RunCost, "usd" | "usdExact" | "unpriced">;

/** A cost's US dollars as Kinemate keeps them: `unpriced` only when it is set, so a known cost leaves it out. */
export const priceOf = ({ usd, usdExact, unpriced }: RunPrice): RunPrice => ({ usd, usdExact, ...(unpriced && { unpriced }) });

/** A run's cost as Kinemate keeps it, from anything that holds one, such as a cost or end event. */
export const costOf = (cost: RunCost): RunCost => ({ tokens: cost.tokens, ...priceOf(cost) });

/** What a run cost before it asked an AI anything. */
export const NO_COST: RunCost = { tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false };

/**
 * Costs added up, such as the turns of a chat. `estimated` counts the costs that are Kinemate's
 * estimate from the tokens, and `unpriced` those that are unknown, which `usd` leaves out.
 */
export const CostSum = z.object({ runs: z.int().nonnegative(), usd: z.number().nonnegative(), estimated: z.int().nonnegative().default(0), unpriced: z.int().nonnegative().default(0) });
export type CostSum = z.infer<typeof CostSum>;

/** Adds up `prices`, each counted once in `runs`. */
export function sumPrices(prices: readonly RunPrice[]): CostSum {
  const sum: CostSum = { runs: prices.length, usd: 0, estimated: 0, unpriced: 0 };
  for (const price of prices) {
    if (price.unpriced) sum.unpriced += 1;
    else {
      sum.usd += price.usd;
      if (!price.usdExact) sum.estimated += 1;
    }
  }
  return sum;
}

/** Adds up sums, such as the chats of one day. */
export const addSums = (sums: readonly CostSum[]): CostSum => ({
  runs: sums.reduce((all, sum) => all + sum.runs, 0),
  usd: sums.reduce((all, sum) => all + sum.usd, 0),
  estimated: sums.reduce((all, sum) => all + sum.estimated, 0),
  unpriced: sums.reduce((all, sum) => all + sum.unpriced, 0),
});

/** How a run ended. */
export const RunEnd = z.enum(["done", "stopped", "spending-limit", "time-limit", "plan-limit", "lock-lost", "failed", "app-closed"]);
export type RunEnd = z.infer<typeof RunEnd>;

/** How much of a plan's usage limit is used, such as from Claude Code's rate limit event. Plan logins only. */
export const PlanLimit = z.object({
  /** Which limit, such as "five_hour" or "seven_day", or "gemini-5h" in Antigravity. */
  window: z.string().min(1),
  /** Its name on screen, when the program names it, such as "Gemini Models · 5-hour". Without it the screens name the window. */
  name: z.string().min(1).optional(),
  /** From 0 to 1. */
  used: z.number().min(0),
  resetsAt: z.iso.datetime().nullable(),
  status: z.enum(["allowed", "allowed_warning", "rejected"]),
});
export type PlanLimit = z.infer<typeof PlanLimit>;

/** What a proposal.json holds of format 1, which is for the cycle a module starts with. */
const ProposalBase = z.object({
  format: z.literal(1),
  /** The part list it was made from. */
  revision: RevisionId,
  ...madeFrom,
  madeAt: z.iso.datetime(),
  madeBy: Person,
  /** The module's last restore or update when the run started (`mark` in `CurrentFile`), none before the first. After another one it is no draft any more. */
  mark: z.string().min(1).optional(),
  run: z.object({ adapter: ProviderKind, model: z.string().min(1).optional(), ...RunCost.pick({ usd: true, usdExact: true, unpriced: true }).shape, seconds: z.number().nonnegative() }),
  /** What the engineer told Claude before the run. */
  hint: z.string(),
  proposal: Proposal,
  /** Claude's questions and the engineer's answers. `answer` is null when none came in time. */
  questions: z.array(z.object({ question: z.string().min(1), options: z.array(z.string()), answer: z.string().nullable() })),
  /** Set on a copy a rewind made, so that proposal `copyOf` waits again: which one waits goes by the newest number. */
  copyOf: ProposalId.optional(),
});
/** <module>/proposals/pNNN/proposal.json: one run's proposal, written once, by the builder. Format 2 is for another `cycle` than the one a module starts with. */
export const ProposalFile = z.discriminatedUnion("format", [ProposalBase, ProposalBase.extend({ format: z.literal(2), cycle: CycleId })]);
export type ProposalFile = z.infer<typeof ProposalFile>;

/** A proposal as far as it says which cycle it is for: none for the one a module starts with. */
type ForCycle = { cycle?: string; proposal: Proposal };
/** The cycle a proposal is for. */
export const cycleOfProposal = (proposal: ForCycle): string => proposal.cycle ?? FIRST_CYCLE;
/** The newest of `proposals`, newest first, that is for `cycle`: only that one can wait for the engineer there. */
export const newestFor = <P extends ForCycle>(proposals: readonly P[], cycle: string): P | undefined => proposals.find((proposal) => cycleOfProposal(proposal) === cycle);
/** What says in a proposal.json which cycle it is for. */
export const forCycle = (cycle: string): { format: 1 } | { format: 2; cycle: string } => (cycle === FIRST_CYCLE ? { format: 1 } : { format: 2, cycle });

/** Where something is, for a run event: its id and its name, as the screens show them. */
const Named = z.object({ id: z.string().min(1), name: z.string() });

/** A step you chose on the timeline and sent with your message: its id, and the words its chip shows. */
export const ChosenStep = z.object({ id: Id, words: z.string().min(1).max(200) });
export type ChosenStep = z.infer<typeof ChosenStep>;

/** A shot of the showcase tour you chose and sent with your message: its id, and the words its chip shows. */
export const ChosenShot = z.object({ shot: ShotId, words: z.string().min(1).max(200) });
export type ChosenShot = z.infer<typeof ChosenShot>;

/**
 * Something of the machine you pointed Kinora at with your message: a part, by its path in the part
 * list, which ends with its copy's number, or a belt or moving group, by its id (`mover`). `n` is
 * its number in the chat: the same thing keeps its number in every message, you and Kinora write
 * "@1" for number 1, and the 3D view shows the number on it. `words` is what its chip shows.
 */
const refShown = { n: z.number().int().min(1).max(99), words: z.string().min(1).max(200) };
export const ChosenRef = z.union([z.object({ ...refShown, path: PartPath }), z.object({ ...refShown, mover: Id })]);
export type ChosenRef = z.infer<typeof ChosenRef>;

/** How hard the model thinks before it acts: more finds more, and costs more. */
export const RunEffort = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type RunEffort = z.infer<typeof RunEffort>;

/** What you sent, and what you chose with it: the steps and the shots it is about, and the things of the machine you pointed at. With `find` it asks to find what moves, and the words are a hint. */
const Sent = z.object({ message: z.string(), find: z.boolean(), steps: z.array(ChosenStep).optional(), shots: z.array(ChosenShot).optional(), refs: z.array(ChosenRef).optional() });

/**
 * A message you wrote while Kinora worked, as it waits for her. `cycle` is the one it is about, left out for the one a module
 * starts with. `model`, `effort` and `ask` are how you chose to run it, for when it starts a turn of its own. A `paused` one
 * is not sent by itself: the turn it waited for was stopped or failed, or Kinemate closed.
 */
export const WaitingMessage = Sent.extend({ id: z.uuid(), cycle: CycleId.optional(), model: z.string().min(1).optional(), effort: RunEffort, ask: z.boolean(), paused: z.literal(true).optional() });
export type WaitingMessage = z.infer<typeof WaitingMessage>;

const MessageIds = z.array(z.uuid()).min(1).max(100);

/**
 * One change of the messages that wait, as a page asks for it. `hold` keeps Kinora from reading some while you edit or drag
 * them, until they are saved, put in order or let go. Ask again within two minutes to keep holding them.
 */
export const LineChange = z.discriminatedUnion("do", [
  z.object({ do: z.literal("hold"), ids: MessageIds }),
  z.object({ do: z.literal("let-go"), ids: MessageIds }),
  z.object({ do: z.literal("order"), ids: MessageIds }),
  z.object({ do: z.literal("edit"), id: z.uuid(), message: z.string().max(2000) }),
  z.object({ do: z.literal("remove"), id: z.uuid() }),
]);
export type LineChange = z.infer<typeof LineChange>;

/** Sends some of the messages that wait now. `waits` is the question or the change the page shows waiting: it is skipped or rejected, instead of stopping Kinora. */
export const SendWaiting = z.object({ do: z.literal("send"), ids: MessageIds, waits: z.string().min(1).optional() });
export type SendWaiting = z.infer<typeof SendWaiting>;

/** What Kinora shows on the timeline: steps it chooses, or a part of the cycle it plays, in seconds. */
export const TimelineShow = z.object({ steps: z.array(Id).optional(), from: z.number().min(0).optional(), to: z.number().min(0).optional() });
export type TimelineShow = z.infer<typeof TimelineShow>;

/** When a run event happened: seconds after its chat started. */
const when = { at: z.number().nonnegative().optional() };

/** A session's id, as the program that keeps it names it. It may go to a program as an argument, so only safe letters. */
export const SessionId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

/**
 * What a Claude Code session cost so far, as Claude Code counts it at the end of a run. A resumed
 * session counts its earlier turns too, so the next run's own cost is what it adds to this.
 */
export const SessionTotal = z.object({ usd: z.number().nonnegative(), models: z.record(z.string(), Tokens) });
export type SessionTotal = z.infer<typeof SessionTotal>;

/**
 * Questions Kinora asked in one go: you answer them one after the other, may go back, and send all the
 * answers together. `id` is the same for all of them, `place` counts from 0, `of` is how many there are.
 */
export const QuestionSet = z.object({ id: z.string().min(1), place: z.number().int().min(0), of: z.number().int().min(2) });
export type QuestionSet = z.infer<typeof QuestionSet>;

/** Set on a turn that plays a recorded run: how long the real one took, in seconds, and about how many events there are to come. */
export const RecordedTurn = z.object({ seconds: z.number().positive(), events: z.number().int().positive() });
export type RecordedTurn = z.infer<typeof RecordedTurn>;

/** What names one thing a checkpoint keeps: the SHA-256 of its JSON. */
const Kept = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * The machine as it was at one moment of a chat, to rewind to: the STEP file it was on, and what names its
 * motion (none before a proposal was accepted), its look with the tours, and its placement. The files stand beside
 * the chat's own, each kept once. `draft` is the proposal of Kinora's that waited for the engineer then in the
 * cycle a module starts with, and `drafts` those that waited in its other cycles, by the cycle's id.
 */
export const Checkpoint = z.object({ revision: RevisionId, motion: Kept.optional(), look: Kept, placement: Kept, draft: ProposalId.optional(), drafts: z.record(CycleId, ProposalId).optional() });
export type Checkpoint = z.infer<typeof Checkpoint>;

/** The proposal that waited at a checkpoint in each cycle, by the cycle's id. */
export const draftsAt = ({ draft, drafts }: Pick<Checkpoint, "draft" | "drafts">): Record<string, string> => ({ ...(draft && { [FIRST_CYCLE]: draft }), ...drafts });
/** The same, as a checkpoint keeps them. */
export const keptDrafts = ({ [FIRST_CYCLE]: draft, ...drafts }: Record<string, string>): Pick<Checkpoint, "draft" | "drafts"> => ({ ...(draft && { draft }), ...(Object.keys(drafts).length > 0 && { drafts }) });

/** Whether two checkpoints keep the same machine. The drafts that waited count too. */
export const sameCheckpoint = (a: Checkpoint, b: Checkpoint) => (["revision", "motion", "look", "placement"] as const).every((part) => a[part] === b[part]) && sameDrafts(draftsAt(a), draftsAt(b));
const sameDrafts = (a: Record<string, string>, b: Record<string, string>) => Object.keys({ ...a, ...b }).every((cycle) => a[cycle] === b[cycle]);

/** The module's last switch before and after a rewind or its Undo (`mark` in `CurrentFile`): both leave the STEP file, so what named its parts before still does. */
const switched = { was: z.string().min(1).optional(), mark: z.string().min(1).optional() };

/**
 * One thing that happened in a chat, as the helper tells the page, and as each line of a chat file
 * keeps it. A chat is a list of turns: each starts with a `turn` event (what you sent), then the
 * events of the one run that answers it, and ends with an `end` event. A chat file from before
 * turns has no `turn` event: its one turn is its head's hint. A tool use names the parts and the
 * space it looks at, so the camera can follow. `at` is when it happened, in seconds after the chat
 * started, as the helper saw it. Events Kinemate kept before it had times have none. A `session`
 * event names the Claude Code session that keeps the chat, so the next turn resumes it; the page
 * shows nothing for it.
 */
export const RunEvent = z.discriminatedUnion("type", [
  /** What you sent: your words, and whether you asked to find what moves (then the words are a hint), with the steps and the shots it is about and the things you pointed at. `recorded` when no AI answers it. `cycle` is the one all of the turn is about, left out for the one a module starts with. `point` is the machine just before it, to rewind to: a chat from before Kinemate kept those has none. `from` on an edited message, in a chat that holds a rewind: it stands in place of turn `from` (0 is the first of those the chat showed then) and the ones after it. `waited` is the id of the message that started it, when it waited or the page gave it one. */
  z.object({ ...when, type: z.literal("turn"), ...Sent.shape, cycle: CycleId.optional(), model: z.string().min(1).optional(), recorded: RecordedTurn.optional(), point: Checkpoint.optional(), from: z.number().int().min(0).optional(), waited: z.uuid().optional() }),
  /** The messages that wait for Kinora now, all of them in their order. Every change of them is one such event, so a crash leaves the line before it or after it, never half of one. See `waitingLine`. */
  z.object({ ...when, type: z.literal("waiting"), messages: z.array(WaitingMessage) }),
  /** Kinora read message `id` of those that waited, here in the turn. */
  z.object({ ...when, type: z.literal("said"), id: z.uuid(), ...Sent.shape }),
  z.object({ ...when, type: z.literal("text"), text: z.string() }),
  /**
   * `show` is what `play` or `select_steps` shows on the timeline once the tool ends well. `views`
   * are the views `suggest_views` suggests, which the chat offers you once it ends well, and
   * `tour` the showcase tour `suggest_tour` suggests.
   */
  z.object({
    ...when,
    type: z.literal("tool"),
    id: z.string().min(1),
    /** The tool's own name, such as "part_info", which picks the row's icon. A chat from before Kinemate kept it has none. */
    tool: z.string().min(1).optional(),
    words: z.string().min(1),
    paths: z.array(PartPath),
    box: z.tuple([Vector, Vector]).optional(),
    show: TimelineShow.optional(),
    views: SuggestedViews.optional(),
    tour: SuggestedTour.optional(),
  }),
  /** A tool use ended. A failed one says `why` in the tool's own words, such as what Kinemate's check refused, when it gave any. */
  z.object({ ...when, type: z.literal("tool-end"), id: z.string().min(1), failed: z.boolean(), why: z.string().max(2000).optional() }),
  /** `several`: you may tick more than one option. `recommended`: the options Kinora would pick itself. `set`: asked together with others, see `QuestionSet`. */
  z.object({ ...when, type: z.literal("question"), id: z.string().min(1), question: z.string().min(1), options: z.array(z.string()), several: z.boolean().optional(), recommended: z.array(z.string()).optional(), set: QuestionSet.optional() }),
  z.object({ ...when, type: z.literal("answer"), id: z.string().min(1), answer: z.string().nullable() }),
  z.object({ ...when, type: z.literal("permission"), id: z.string().min(1), words: z.string().min(1) }),
  z.object({ ...when, type: z.literal("permitted"), id: z.string().min(1), allow: z.boolean() }),
  z.object({ ...when, type: z.literal("proposal"), proposal: ProposalId }),
  z.object({ ...when, type: z.literal("cost"), ...RunCost.shape }),
  // The limit that matters most now, and every window the event named, such as 5-hour and weekly.
  z.object({ ...when, type: z.literal("limit"), ...PlanLimit.shape, windows: z.array(PlanLimit).optional() }),
  z.object({ ...when, type: z.literal("end"), end: RunEnd, message: z.string().optional(), log: z.array(z.string()).optional(), seconds: z.number().nonnegative(), ...RunCost.shape }),
  /** The chat's Claude Code session: when a run starts a new one, and at its end with what the session cost so far. */
  z.object({ ...when, type: z.literal("session"), id: SessionId, total: SessionTotal.optional() }),
  /**
   * A change Kinora makes to the saved motion, or to the shots of the tour `tourId`: each step and each
   * group, or each shot, before and after, and why. With `ask` it waits for the engineer's Accept or
   * Reject; without, it goes in at once. A `change-end` follows. Chats from before group changes have no
   * `groups`, those from before shot changes no `shots`, and those from before several tours no `tourId`:
   * a change of shots is then of `FIRST_TOUR`. `hides` is what the whole tour hides, when the change is about
   * that too: its `shots` may be an empty list then.
   */
  z.object({ ...when, type: z.literal("change"), id: z.string().min(1), why: z.string(), steps: z.array(ChangedStep), groups: z.array(ChangedGroup).optional(), shots: z.array(ChangedShot).optional(), hides: ChangedHides.optional(), tourId: TourId.optional(), ask: z.boolean() }),
  /**
   * How a change ended: in the motion or the tour, rejected by the engineer, not made (`why` says why),
   * or no answer in time. An applied one has its steps or shots as they went in, which Undo puts back: the
   * engineer may have changed them while the card waited. `made` is the tour made from the motion that a
   * change of shots wrote down, as an edit by hand does: with that change undone, the tour is made from the
   * motion again. `mark` is the module's last restore or update as it went in (see `CurrentFile`), none before
   * the first: after another one, Undo would bring back names of the other STEP file, so it is refused.
   */
  z.object({ ...when, type: z.literal("change-end"), id: z.string().min(1), result: z.enum(["applied", "rejected", "failed", "no-answer"]), why: z.string().max(2000).optional(), steps: z.array(ChangedStep).optional(), groups: z.array(ChangedGroup).optional(), shots: z.array(ChangedShot).optional(), hides: ChangedHides.optional(), tourId: TourId.optional(), made: z.array(TourShot).optional(), mark: z.string().min(1).optional() }),
  /** The engineer took back Kinora's changes `ids`, with Undo or Undo all. */
  z.object({ ...when, type: z.literal("undone"), ids: z.array(z.string().min(1)).min(1) }),
  /**
   * The engineer rewound to just before the message of turn `turn` (0 is the first of those the chat showed then),
   * sent at `sentAt`. The machine went from `before` to `to`, and the chat too, unless `keepsChat`. See `shownEvents`.
   */
  z.object({ ...when, type: z.literal("rewound"), id: z.string().min(1), turn: z.number().int().min(0), sentAt: when.at, keepsChat: z.boolean(), before: Checkpoint, to: Checkpoint, ...switched }),
  /** The engineer took back rewind `id`: the machine and the chat are as they were before it. */
  z.object({ ...when, type: z.literal("rewind-undone"), id: z.string().min(1), ...switched }),
  /** The rewind, or the Undo of one, whose switch would have been `mark` never reached the machine, as after a crash or on a full disk: it counts for nothing. */
  z.object({ ...when, type: z.literal("rewind-failed"), mark: z.string().min(1) }),
]);
export type RunEvent = z.infer<typeof RunEvent>;

/**
 * The first line of a chat file, which keeps one chat's events on this computer only, next to
 * settings.json. It says enough to list past chats without reading the rest: its first message
 * (`hint`), and whether that asked to find what moves. Chats from before turns all did.
 */
export const ChatHead = z.object({
  format: z.literal(1),
  startedAt: z.iso.datetime(),
  workspace: Named,
  module: Named,
  /** The module's `createdAt`, which tells it from one made later in the same folder. Older chats leave it out. */
  moduleMadeAt: z.iso.datetime().optional(),
  revision: RevisionId,
  hint: z.string(),
  find: z.boolean().default(true),
  adapter: ProviderKind,
  /** The model the chat started on. None when the program used its own default. */
  model: z.string().min(1).optional(),
});
export type ChatHead = z.infer<typeof ChatHead>;

/** How much of what you asked a usage line keeps. */
export const USAGE_ASKED_LENGTH = 100;

/** One line of usage.jsonl, next to settings.json: one ended run. This computer only. */
export const UsageLine = z.object({
  format: z.literal(1),
  at: z.iso.datetime(),
  workspace: Named,
  module: Named,
  adapter: ProviderKind,
  /** The main model, or none when the program used its own default. `models` splits the tokens by every model the run used. */
  model: z.string().min(1).optional(),
  ...RunCost.shape,
  models: z.record(z.string(), Tokens),
  seconds: z.number().nonnegative(),
  ended: RunEnd,
  limit: PlanLimit.optional(),
  /** Every window of the plan's limit as the run left it, such as 5-hour and weekly. */
  windows: z.array(PlanLimit).optional(),
  /** The start of what you asked, so the Usage page can say what the run was for. Older lines leave it out. */
  asked: z.string().max(USAGE_ASKED_LENGTH).optional(),
});
export type UsageLine = z.infer<typeof UsageLine>;

/**
 * request.json in a run folder on this computer: what the tool box reads. Paths are full paths.
 * Questions go into `questions` as <id>.question.json, and the helper writes <id>.answer.json next
 * to each. A good proposal goes to `proposal`. `beat` is the helper's heartbeat file, which holds
 * Claude Code's process number: when it is more than 5 s old, the helper is gone, and the tool box
 * ends Claude Code and itself. `motion` and `proposals` are the module's motion.json and proposals
 * folder, which the step tools read to see the cycle as the engineer sees it and what is approved;
 * without them those tools say they can't work. `check` is a text file the helper keeps up to date
 * with what holds what in the cycle as it plays, for the `cycle` tool.
 */
export const ToolboxRequest = z.object({
  format: z.literal(1),
  tree: z.string().min(1),
  parts: z.string().min(1),
  /** Which axis of the drawing is up, so "above" means something to Claude. */
  up: Up,
  /** Which side of the machine is its front, where people stand, so a tour can film it from there. */
  front: Side.optional(),
  questions: z.string().min(1),
  proposal: z.string().min(1),
  beat: z.string().min(1),
  /** How long a question waits for an answer, in seconds. */
  answerWithin: z.number().positive(),
  motion: z.string().min(1).optional(),
  proposals: z.string().min(1).optional(),
  /** The cycle of motion.json the run works on. Without it, the one a module starts with. */
  cycle: CycleId.optional(),
  check: z.string().min(1).optional(),
  /** Where the tour guide's facts are kept: where each thing that moves stands as each step starts. The helper writes them with the check. */
  tour: z.string().min(1).optional(),
  /** Where the showcase tour's camera line is kept (`CameraLine`), for the shot tools. The helper writes it at the start and after each change. No file while there is no line to change. */
  camera: z.string().min(1).optional(),
  /** Set for a run that answers one question of the compare page: the tool box then only looks, and hands in one answer. */
  asks: z.literal("question").optional(),
  /**
   * What tells a message of the engineer's from any other text in a tool's answer: made anew for each run, so nothing
   * from outside can hold it. Kinora hears it in the run's first message. Without it no message goes in.
   */
  mark: z.string().regex(/^[0-9a-f]{12}$/).optional(),
});
export type ToolboxRequest = z.infer<typeof ToolboxRequest>;

/**
 * The answers of a question that asks the engineer to allow one thing, such as a change to an
 * approved step: the page shows it as an Allow and Deny card, with no box for other words.
 */
export const ALLOW_OR_DENY = ["Allow", "Deny"] as const;
/** True for a question whose answers are exactly Allow and Deny. */
export const allowOrDeny = (options: readonly string[]) => options.length === 2 && options[0] === ALLOW_OR_DENY[0] && options[1] === ALLOW_OR_DENY[1];

/** What one thing of an approved step is now, and what it would become. Null for a thing it doesn't have yet. */
const change = <What extends string, Value extends z.ZodType>(what: What, value: Value) => z.object({ what: z.literal(what), from: value.nullable(), to: value });

/**
 * What Kinora asks when it wants to change a step the engineer approved: the step by the names on the
 * timeline, each thing that would change, or none to take the step away, and why, in Kinora's words.
 * The tool box writes it as plain facts, because it doesn't know the engineer's language. The helper
 * writes the question from it.
 */
export const ApprovedAsk = z.object({
  step: z.discriminatedUnion("do", [
    /** `turns` for a turn, whose `to` is in degrees. A slide's is in mm. */
    z.object({ do: z.literal("move"), name: z.string(), turns: z.boolean(), to: z.number() }),
    z.object({ do: z.literal("run"), name: z.string(), to: z.string().optional() }),
    /** `onto` when `to` is another carried thing, such as the pallet of a carton. */
    z.object({ do: z.literal("pass"), name: z.string(), to: z.string(), onto: z.boolean(), at: z.string().optional() }),
  ]),
  changes: z.array(
    z.discriminatedUnion("what", [
      change("to", z.union([z.number(), z.string().min(1)])),
      change("at", z.string().min(1)),
      change("time", Seconds),
      change("profile", MoveProfile),
      change("axis", Direction),
      change("origin", Vector),
      change("travel", z.number()),
    ]),
  ),
  why: z.string(),
});
export type ApprovedAsk = z.infer<typeof ApprovedAsk>;

/** The longest reason Kinora may give with an answer: a few lines of a small card. */
export const REPLY_WHY_MAX = 180;

/**
 * <id>.question.json: a question the tool box asks the engineer, in Kinora's own words, or one to change
 * an approved step (`approved`), which the helper puts into words. With `several` they may tick more than
 * one option; `recommended` are the options Kinora would pick.
 */
export const ToolboxQuestion = z.union([
  z.object({ format: z.literal(1), question: z.string().min(1), options: z.array(z.string()), several: z.boolean().optional(), recommended: z.array(z.string()).optional(), set: QuestionSet.optional() }),
  z.object({ format: z.literal(1), approved: ApprovedAsk, options: z.array(z.string()) }),
]);
export type ToolboxQuestion = z.infer<typeof ToolboxQuestion>;

/**
 * <id>.reply.json: Kinora's answer to the one question a run with `asks` was given. `answer` is in the words its
 * message asked for, such as "100" or "same", and left out when she can't tell. `why` is for the engineer.
 */
export const ToolboxReply = z.object({ format: z.literal(1), answer: z.string().min(1).optional(), why: z.string().trim().min(1).max(REPLY_WHY_MAX) });
export type ToolboxReply = z.infer<typeof ToolboxReply>;

/**
 * <id>.answer.json: the engineer's answer, or null to tell Claude to go with its best evidence. A
 * change that went in also has `check`: what holds what in the motion after it, and every line that
 * is wrong, so Kinora sees what the change did without asking. After a change of shots the camera line in
 * the run's folder says it.
 */
export const ToolboxAnswer = z.object({ format: z.literal(1), answer: z.string().nullable(), check: z.string().optional() });
export type ToolboxAnswer = z.infer<typeof ToolboxAnswer>;

/**
 * m<N>.message.json: what the engineer wrote while Kinora works, for the top of the tool box's next answer, the
 * lowest number first. Whoever makes m<N>.claim has it: the tool box to hand it over, or the helper to take it back.
 */
export const ToolboxMessage = z.object({ format: z.literal(1), text: z.string().min(1) });
export type ToolboxMessage = z.infer<typeof ToolboxMessage>;

/** m<N>.receipt.json: message m<N> went into an answer of `tool` at `at`, in milliseconds since 1970. */
export const ToolboxReceipt = z.object({ format: z.literal(1), tool: z.string().min(1), at: z.number() });
export type ToolboxReceipt = z.infer<typeof ToolboxReceipt>;

/**
 * <id>.change.json: a change Kinora makes to the saved motion while the timeline is the engineer's
 * own, written by a step tool, `change_group` or `propose_see_through`, or to the showcase tour, written by
 * a shot tool. A change has `shots` alone: each shot it changes, adds (a new id) or takes away (null), with
 * only the fields it sets. One of what the whole tour hides has `hiding` alone: the parts to `hide` in every
 * shot, and those to `show` again. `steps` names each step it
 * changes, adds (a new id) or takes away (null), as a draft has it; `groups` each group whose mount
 * or carrying it changes, with both as they are after (left out for none); `allowed` the approved
 * steps the engineer let it change in this run, which only the tool box writes. The helper shows it, asks the engineer first
 * when Settings says so, makes it through the one change path, and writes <id>.answer.json: "Accept"
 * once it is in, "Reject", or words that say why it couldn't be made.
 */
export const ToolboxChange = z.object({
  format: z.literal(1),
  why: z.string().min(1),
  steps: z.array(z.object({ id: Id, step: CycleStep.nullable() })).optional(),
  groups: z.array(GroupHold.extend({ id: Id })).optional(),
  allowed: Allowed.optional(),
  seeThrough: z.object({ step: Id, parts: z.array(PartPath).min(1) }).optional(),
  shots: z.array(z.object({ id: ShotId, shot: ShotEdit.nullable() })).min(1).max(SHOTS_MAX).optional(),
  hiding: z.object({ hide: HiddenParts, show: HiddenParts }).partial().optional(),
});
export type ToolboxChange = z.infer<typeof ToolboxChange>;

/** The answer to a change once it is in the motion. */
export const CHANGE_ACCEPTED = "Accept";
/** The answer to a change the engineer rejected. */
export const CHANGE_REJECTED = "Reject";

/** Runs added up over a stretch of time, with their tokens (see `CostSum`). */
export const UsageTotal = CostSum.extend({ tokens: Tokens });
export type UsageTotal = z.infer<typeof UsageTotal>;

/** One window of the plan's limit, and when Kinemate saw it: the end of a run, or a read of the plan. */
export const SeenLimit = PlanLimit.extend({ seenAt: z.iso.datetime() });
export type SeenLimit = z.infer<typeof SeenLimit>;

/**
 * What Settings shows about this computer's runs: totals for today, this week from Monday and this
 * month, by this computer's clock; the newest runs, newest first; and the plan's limit as the
 * newest run that saw it left it.
 */
export const UsageSummary = z.object({ today: UsageTotal, week: UsageTotal, month: UsageTotal, recent: z.array(UsageLine), limits: z.array(SeenLimit) });
export type UsageSummary = z.infer<typeof UsageSummary>;

/**
 * The runs of the AI you chose added up (`GET /api/usage`), and which AI that was, so a screen can
 * tell them from the account of another AI read around a switch.
 */
export const ChosenUsage = UsageSummary.extend({ provider: ProviderKind.nullable() });
export type ChosenUsage = z.infer<typeof ChosenUsage>;

/**
 * Your plan as its program reads it, without asking the AI anything: its name, the account's email,
 * every window of its limit (5-hour, weekly, weekly for one model) and whether extra usage is on.
 * Null where the program doesn't say. In Claude Code, a window of one model only has the id
 * `seven_day:<model>`, such as `seven_day:Fable`.
 */
export const PlanUsage = z.object({
  plan: z.string().min(1).nullable(),
  email: z.string().optional(),
  limits: z.array(SeenLimit),
  extraUsage: z.boolean().nullable(),
});
export type PlanUsage = z.infer<typeof PlanUsage>;

/**
 * Which AI you chose, whether it runs on a plan with limits (`planLimit`), and that plan when it
 * could be read: what the side panel and Settings › AI show at the top. Off a plan, `withKey` says
 * if an API key in Kinemate's keychain pays, and `exactCost` if the costs shown are what the AI said
 * or Kinemate's own estimate.
 */
export const UsageAccount = z.object({ provider: ProviderKind.nullable(), planLimit: z.boolean(), plan: PlanUsage.nullable(), withKey: z.boolean().default(true), exactCost: z.boolean().default(true) });
export type UsageAccount = z.infer<typeof UsageAccount>;

/**
 * What Settings › AI draws first for the AI you chose, read by the helper with the page: how it is
 * paid for and its runs added up, without its plan, which only its program can read. `at` is when it
 * was read, by this computer's clock, so a newer read can take its place.
 */
export type UsageStart = Omit<UsageAccount, "provider" | "plan"> & { provider: ProviderKind; summary: UsageSummary; at: number };

/** How far back the Usage page looks: by day for 7 and 30 days, by month for 12 months. */
export const UsageRange = z.enum(["7d", "30d", "12m"]);
export type UsageRange = z.infer<typeof UsageRange>;

/** What the Usage page asks for: a stretch of time, a page of the runs, and what to keep. */
export const UsageQuery = z.object({
  range: UsageRange.default("30d"),
  page: z.coerce.number().int().min(1).default(1),
  provider: ProviderKind.optional(),
  workspace: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  ended: RunEnd.optional(),
});
export type UsageQuery = z.input<typeof UsageQuery>;

/** One day, or one month in a 12-month range: when it starts, by this computer's clock, and its runs added up. `usdExact` is false when a run's cost in it is estimated or unknown. */
export const UsageBucket = z.object({ start: z.iso.date(), runs: z.int().nonnegative(), usd: z.number().nonnegative(), usdExact: z.boolean().default(true), unpriced: z.int().nonnegative().default(0), tokens: z.int().nonnegative() });
export type UsageBucket = z.infer<typeof UsageBucket>;

/**
 * The Usage page: the runs of the stretch that match what you keep, added up, split by provider and
 * by day or month, with one page of them, newest first. `count` and `workspaces` say how many runs
 * match, and in how many workspaces. `choices` lists what you can keep: every provider, workspace
 * and model in the stretch.
 */
export const UsageReport = z.object({
  range: UsageRange,
  total: UsageTotal,
  seconds: z.number().nonnegative(),
  byProvider: z.array(z.object({ provider: ProviderKind, total: UsageTotal })),
  buckets: z.array(UsageBucket),
  runs: z.array(UsageLine),
  count: z.int().nonnegative(),
  workspaces: z.int().nonnegative(),
  page: z.int().min(1),
  pages: z.int().min(1),
  choices: z.object({ providers: z.array(ProviderKind), workspaces: z.array(Named), models: z.array(z.string()) }),
});
export type UsageReport = z.infer<typeof UsageReport>;

/**
 * A message that waits, as the page shows it. `goes` says when Kinora reads it: with the next answer of a tool, or only once
 * this turn is over, such as when it is about another cycle than the one she works on.
 */
export const WaitingNow = WaitingMessage.extend({ goes: z.enum(["next-answer", "next-turn"]) });
export type WaitingNow = z.infer<typeof WaitingNow>;

/**
 * A module's chat as the page follows it: the chat on this computer, or null when there is none,
 * and its events from number `after` on. Ask again with `after` set to `next`. `id` is the chat's,
 * `hint` its first message, `startedAt` when it started, `ended` whether its newest turn ended, and `writing`
 * is there while Kinora writes motion to hand in, which is no event: ask again with it, to hear when it changes.
 * A chat stays here until the next one starts, so a reload still shows how it ended. `waiting` are the messages that
 * wait for Kinora, in their order: every change of them comes with an event.
 */
export const RunNews = z.object({
  run: z.object({ id: z.string().min(1), hint: z.string(), startedAt: z.iso.datetime(), ended: z.boolean(), writing: z.literal(true).optional() }).nullable(),
  events: z.array(RunEvent),
  next: z.int().nonnegative(),
  waiting: z.array(WaitingNow),
});
export type RunNews = z.infer<typeof RunNews>;

/**
 * What Kinora does on a module, as the module's tab and its row in the sidebar show it: she works, she waits for you,
 * she is done, or a fault stopped her. The last two only until you look at the module.
 */
export const KinoraSign = z.enum(["work", "ask", "done", "bad"]);
export type KinoraSign = z.infer<typeof KinoraSign>;

/** The signs of every module on this computer that has one, by the ids of the module and its workspace. */
export const KinoraSigns = z.array(z.object({ workspace: z.string().min(1), module: z.string().min(1), sign: KinoraSign }));
export type KinoraSigns = z.infer<typeof KinoraSigns>;

/** A past chat as the list shows it: its first line, its id, and how its newest turn ended, with the time and cost of all its turns, once it has. `rewinds`: it shows a rewind, whose Undo goes with the chat. */
export const ChatListed = ChatHead.omit({ format: true }).extend({
  id: z.string().min(1),
  ended: CostSum.extend({ end: RunEnd, seconds: z.number().nonnegative() }).optional(),
  rewinds: z.literal(true).optional(),
});
export type ChatListed = z.infer<typeof ChatListed>;

/** One past chat: its first line, then every event the run had, as far as it got. */
export const Chat = z.object({ head: ChatListed, events: z.array(RunEvent) });
export type Chat = z.infer<typeof Chat>;

/** A saved proposal as the list shows it: the file without its `format`, and its folder's name as `id`. No `cycle`: it is for the one a module starts with. `past`: it is no draft, as a restore or an update came after its run started (see `CurrentFile`). */
export const ProposalListed = ProposalBase.omit({ format: true }).extend({ id: ProposalId, cycle: CycleId.optional(), past: z.literal(true).optional() });
export type ProposalListed = z.infer<typeof ProposalListed>;

/**
 * note.json in a run folder on this computer: the run's usage line so far, and which chat is its.
 * The helper rewrites it as the run goes. When the app closes mid-run, the next start writes it to
 * the usage file, ended "app-closed", and ends the chat.
 */
export const RunNote = z.object({
  format: z.literal(1),
  /** Left out for a run with no chat, such as one that answers a question of the compare page. */
  chat: z.object({ workspace: z.string().min(1), module: z.string().min(1), run: z.string().min(1) }).optional(),
  /** Left out for a recorded run: no AI ran. */
  usage: UsageLine.optional(),
});
export type RunNote = z.infer<typeof RunNote>;

/**
 * A model your AI offers, by the id it takes, such as "claude-fable-5-2", or "opencode/big-pickle"
 * where a program names the service first. The program says which ones (`AiModel`), so a new model
 * needs no change here. No spaces, no `..`, and no `/` at either end or twice in a row.
 */
export const RunModel = z
  .string()
  .max(120)
  .regex(/^[a-z0-9][\w.[\]-]*(?:\/[\w.[\]-]+)*$/i, "That is not a model name.")
  .refine((id) => !id.includes(".."), "That is not a model name.");
export type RunModel = z.infer<typeof RunModel>;

/** One model in your Claude Code's model menu, with its own words and the efforts it takes. */
export const AiModel = z.object({ id: RunModel, name: z.string().min(1), about: z.string(), efforts: z.array(RunEffort) });
export type AiModel = z.infer<typeof AiModel>;

/** The models a run may use, as Claude Code lists them. */
export const AiModels = z.array(AiModel);

/** The models shown when Claude Code can't be asked, such as before it is set up. */
export const KNOWN_MODELS: AiModel[] = [
  { id: "claude-opus-5-5", name: "Opus 5.5", about: "", efforts: [...RunEffort.options] },
  { id: "claude-sonnet-5-5", name: "Sonnet 5.5", about: "", efforts: [...RunEffort.options] },
  { id: "claude-haiku-5-5", name: "Haiku 5.5", about: "", efforts: [...RunEffort.options] },
];

export const DEFAULT_RUN_CHOICE: { model: RunModel; effort: RunEffort; ask: boolean } = { model: "claude-opus-5-5", effort: "high", ask: false };

/**
 * The model a run on `kind` uses when you picked none: Kinemate's usual one on Claude. Another AI
 * gets none, so its program uses its own default: Claude's model is never sent to another AI.
 */
export const defaultModelOf = (kind: ProviderKind): RunModel | undefined => (isClaude(kind) ? DEFAULT_RUN_CHOICE.model : undefined);
