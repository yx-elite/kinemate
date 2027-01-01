import { allTours, type ChangedGroup, cycleOf, cycleOfProposal, cyclesOf, EMPTY_MOTION, FIRST_TOUR, holdOf, type LookFile, mergeInCycle, type MotionFile, type MotionStep, type Proposal, type RunEvent, sameContents, type SavedMotion, type Tour } from "@kinemate/schema";
import type { Machine } from "@kinemate/workspace";
import { withShots } from "@/lib/kinora-shots";
import { type MadeChange, madeChanges } from "./made-changes";

/** How many things of `now` are as none of the lists `known` has them. A thing that is gone counts too, unless one of the lists lacks it. */
function unlike<T>(now: readonly T[], known: readonly (readonly T[])[], key: (thing: T) => string): number {
  const [current, ...others] = [now, ...known].map((list) => new Map(list.map((thing) => [key(thing), thing])));
  const all = new Set([now, ...known].flatMap((list) => list.map(key)));
  return [...all].filter((id) => !others.some((other) => sameContents(current!.get(id), other.get(id)))).length;
}

/** Steps as what they do: who approved one is no edit. */
const plain = (steps: readonly MotionStep[] = []) => steps.map((step) => ({ ...step, approved: undefined }));

/** `steps` as Kinora's changes `made` left them. */
function changedBy(steps: readonly MotionStep[], made: readonly MadeChange[]): MotionStep[] {
  const next = new Map(steps.map((step) => [step.id, step]));
  for (const { id, after } of made.flatMap((change) => change.steps)) {
    if (after) next.set(id, after);
    else next.delete(id);
  }
  return [...next.values()];
}

/** `movers`, groups or belts, with what holds each as the last of Kinora's changes to it left it. */
const heldBy = <T extends MotionFile["groups"][number] | MotionFile["belts"][number]>(movers: readonly T[], held: readonly ChangedGroup[]): T[] =>
  movers.map((mover) => {
    const last = held.findLast((change) => change.id === mover.id);
    return last ? { ...mover, ...Object.fromEntries(Object.keys(holdOf(mover)).map((key) => [key, undefined])), ...last.after } : mover;
  });

/** A proposal Kinora handed in, and the cycle it is for, none for the one a module starts with. */
type HandedIn = { cycle?: string; proposal: Proposal };

/**
 * How many parts of the motion somebody changed besides Kinora, between `was` and `now`: the steps, the target and the name of each
 * cycle, and what moves, which all of them share. A cycle that came or went is one.
 */
function motionEdits(was: SavedMotion | null, now: SavedMotion | null, made: readonly MadeChange[], proposals: readonly HandedIn[]): number {
  if (sameContents(was, now)) return 0;
  const [before, after] = [was ?? EMPTY_MOTION, now ?? EMPTY_MOTION];
  const merged = proposals.flatMap((file) => {
    const cycle = cycleOfProposal(file);
    return cycleOf(before, cycle) ? [{ cycle, motion: mergeInCycle(before, cycle, "p001", file.proposal) }] : [];
  });
  const held = made.flatMap((change) => change.groups);
  /** Each list of a kind as Kinora may have left it: before and after her changes. */
  const lists = <M, T>(known: readonly M[], of: (motion: M) => T[], after: (list: T[]) => T[]) => known.flatMap((motion) => [of(motion), after(of(motion))]);
  const shared = [before, ...merged.map(({ motion }) => motion)];
  const cycles = [...new Set([...cyclesOf(before), ...cyclesOf(after)].map(({ id }) => id))].map((id) => {
    const [old, current] = [before, after].map((file) => cyclesOf(file).find((cycle) => cycle.id === id));
    if (!old || !current) return 1;
    const [hers, known] = [made.filter(({ cycle }) => cycle === id), [old, ...merged.flatMap(({ cycle, motion }) => (cycle === id ? [motion] : []))]];
    return unlike(plain(current.steps), lists(known, (cycle) => cycle.steps, (steps) => changedBy(steps, hers)).map(plain), (step) => step.id) + Number(old.target !== current.target) + Number(old.name !== current.name);
  });
  return (
    cycles.reduce((sum, edits) => sum + edits, 0) +
    unlike(after.groups, lists(shared, (motion) => motion.groups, (groups) => heldBy(groups, held)), (group) => group.id) +
    unlike(after.belts, lists(shared, (motion) => motion.belts, (belts) => heldBy(belts, held)), (belt) => belt.id) +
    unlike(after.stations, shared.map((motion) => motion.stations), (station) => station.name)
  );
}

/**
 * Whether somebody besides Kinora changed a tour, whose own changes to it are `made`. `written` are the shots an automatic tour got as
 * she changed it first. A camera that follows a thing goes along by itself when its step moves, so the cameras of a tour she changed don't count.
 */
function tourEdited(was: Tour | undefined, now: Tour | undefined, made: readonly MadeChange[], written: Tour["shots"]): boolean {
  if (sameContents(was, now)) return false;
  if (!was || !now || made.length === 0) return true;
  const hiding = made.some((change) => change.hides);
  const still = ({ shots, hides, ...rest }: Tour) => ({ ...rest, ...(!hiding && { hides }), shots: shots?.map((shot) => ({ ...shot, camera: undefined })) });
  return !sameContents(still(now), still({ ...was, shots: withShots(was.shots ?? written ?? [], made.flatMap((change) => change.shots)) }));
}

/**
 * About how many things somebody changed by hand between `was` and `now`: steps, groups and the like one by one, a
 * tour as one, and each choice of the look. What Kinora changed in `events`, or handed in (`proposals`) and the
 * engineer took over, is no edit by hand. A rewind says it before it takes them back, and rather too often than not at all.
 */
export function editsByHand(was: Machine, now: Machine, events: readonly RunEvent[], proposals: readonly HandedIn[]): number {
  const made = madeChanges(events);
  // A cycle that came or went counts by itself, and its tours with it.
  const [old, current] = [was, now].map(({ motion }) => cyclesOf(motion ?? EMPTY_MOTION).map(({ id }) => id));
  const both = old!.filter((id) => current!.includes(id));
  const [before, after] = [was.look, now.look].map((look) => new Map(allTours(look, both).map((tour) => [tour.id, tour])));
  const about = (tourId: string | undefined, id: string) => (tourId ?? FIRST_TOUR) === id;
  const tours = [...new Set([...before!.keys(), ...after!.keys()])].filter((id) => {
    const written = events.find((event) => event.type === "change-end" && event.made && about(event.tourId, id));
    const filmed = made.filter((change) => (change.shots.length > 0 || change.hides) && about(change.tourId, id));
    return tourEdited(before!.get(id), after!.get(id), filmed, written?.type === "change-end" ? written.made : undefined);
  });
  const choices = [...new Set([...Object.keys(was.look), ...Object.keys(now.look)] as (keyof LookFile)[])].filter((key) => key !== "tours" && !sameContents(was.look[key], now.look[key]));
  return motionEdits(was.motion, now.motion, made, proposals) + tours.length + choices.length + Number(!sameContents(was.placement, now.placement));
}
