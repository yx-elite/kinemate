import { type Carries, type ChangedGroup, type ChangedShot, type ChangedStep, GROUND, type MotionFile, type MotionStep, ownerOf } from "@kinemate/schema";
import { rowText, type ShotNames, type ShotRow, shotRows, shotsAsk } from "@/components/tour/shot-words";
import { AGENT } from "@/lib/agent";
import { round, wordsFor } from "./timeline/words";

/** A profile in a word: its name, or "own" for corners you dragged. */
const profileOf = (step: MotionStep) => (step.do !== "move" ? "" : typeof step.profile === "string" ? step.profile : "own");

/** Seconds to 0.01 s: a change such as 0.2 → 0.15 s must not read as 0.2 → 0.2 s. */
const seconds = (value: number) => (Math.round(value * 100) / 100).toLocaleString("en");

/** How many parts, in words: "1 part" or "3 parts". */
const partsText = (count: number) => (count === 1 ? "1 part" : `${count} parts`);

/** A change's reason after "Because", its first word in lower case unless it is a name such as "CDQ". */
export const becauseText = (why: string) => `Because ${/^[A-Z][a-z]/.test(why) ? why.charAt(0).toLowerCase() + why.slice(1) : why}`;

type Change = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[]; shots: readonly ChangedShot[] };

/** What a change of Kinora's that waits for you says: its headline, and a line for each step or group under it, or a row for each of several shots. */
export function askText({ steps, groups, shots }: Change, names: ShotNames): { headline: string; facts?: string; lines: string[]; rows: ShotRow[] } {
  if (shots.length === 0) return { headline: `${AGENT} wants to change the motion`, lines: changeLines(names.motion, steps, groups), rows: [] };
  return { ...shotsAsk(shots, names), lines: [] };
}

/** Each thing a change of Kinora's touched, in one short line. */
export const linesOf = ({ steps, groups, shots }: Change, names: ShotNames): string[] => (shots.length > 0 ? shotRows(shots, names).map(rowText) : changeLines(names.motion, steps, groups));

/** Why, in Kinora's words: a reason for a change to the motion, and what the change of a shot does for the film. */
export const whyText = ({ shots, why }: Pick<Change, "shots"> & { why: string }) => (shots.length > 0 ? why : becauseText(why));

/** What Kinora asks to change, by name. */
export const changesWhat = ({ shots }: Pick<Change, "shots">) => (shots.length > 0 ? "the tour" : "the motion");

/**
 * Each step and each group a change of Kinora's touched, in one short line, for its card and its
 * line in the chat: what moves, then what changed from before to after, such as "Stopper: time 0.6
 * → 0.4 s" or "Pop-up: carries from 10 → 12 mm". Names come from `motion`, what moves on the
 * timeline now.
 */
export function changeLines(motion: Pick<MotionFile, "belts" | "groups" | "steps"> | null, steps: readonly ChangedStep[], groups: readonly ChangedGroup[] = []): string[] {
  const known = [...(motion?.steps ?? []), ...steps.flatMap((step) => [step.before, step.after].filter((one): one is MotionStep => one !== null))];
  const words = wordsFor(motion ?? { belts: [], groups: [] }, known);
  const nameOf = (step: MotionStep) => words.nameOf(ownerOf(step));
  const lines = steps.map(({ before, after }) => {
    if (!before && after) return `${nameOf(after)}: new step, ${words.what(after)}, ${seconds(after.time)} s, ${words.start(after)}`;
    if (before && !after) return `${nameOf(before)}: step removed (${words.what(before)})`;
    if (!before || !after) return "";
    const unit = (step: MotionStep) => words.what(step).replace(/^.* to [\d.,]+/, "");
    const changed: string[] = [];
    if (JSON.stringify(before.start) !== JSON.stringify(after.start)) changed.push(`starts ${words.start(before)} → ${words.start(after)}`);
    if (before.time !== after.time) changed.push(`time ${seconds(before.time)} → ${seconds(after.time)} s`);
    if (before.do === "move" && after.do === "move" && before.to !== after.to) changed.push(`to ${round(before.to)} → ${round(after.to)}${unit(after)}`);
    if (before.do === "run" && after.do === "run" && before.to !== after.to) changed.push(`runs to ${after.to ?? "no station"}`);
    if (before.do === "pass" && after.do === "pass" && before.to !== after.to) changed.push(`passes to ${words.holderOf(before.to)} → ${words.holderOf(after.to)}`);
    if (before.do === "pass" && after.do === "pass" && before.at !== after.at) changed.push(after.at ? `shows up at ${after.at}` : "stays where it is");
    if (profileOf(before) !== profileOf(after)) changed.push(`${profileOf(before)} → ${profileOf(after)} profile`);
    const glass = after.seeThrough;
    if (glass && JSON.stringify(glass) !== JSON.stringify(before.seeThrough)) changed.push(`${partsText(glass.parts.length)} see-through while it plays`);
    return `${nameOf(after)}: ${changed.join(", ") || "set again, as it was"}`;
  });
  return [...lines, ...groups.map((group) => groupLine(motion, words, group))];
}

/** How a slide or turn carries, in words: "lifts from 10 mm" or "pushes from 20 mm". */
const carryText = (carries: Carries, unit: string) => `${carries.way ?? "lifts"} from ${round(carries.from)}${unit}`;

/**
 * A group's change in one line: what it is mounted on now, such as "Gripper: now mounted on Lift",
 * and what it carries, such as "Pop-up: carries from 10 → 12 mm", "Pusher: pushes from 20 mm" or
 * "Pop-up: carries nothing now". A carried thing says who holds it as the cycle starts, and the
 * copies it gains or loses; a slide or turn where it starts and how it turns; a belt its speed.
 */
function groupLine(motion: Pick<MotionFile, "groups"> | null, words: ReturnType<typeof wordsFor>, { id, before, after }: ChangedGroup): string {
  const group = motion?.groups.find((found) => found.id === id);
  const unit = group?.kind === "turn" ? "°" : " mm";
  const changed: string[] = [];
  if (before.on !== after.on) {
    if (group?.kind === "carried") changed.push(`starts on ${words.holderOf(after.on ?? GROUND)}`);
    else changed.push(after.on === undefined ? "mounted on nothing now" : `now mounted on ${words.nameOf(after.on)}`);
  }
  const [was, now] = [before.carries, after.carries];
  if (JSON.stringify(was) !== JSON.stringify(now)) {
    if (!now) changed.push("carries nothing now");
    else if (was && (was.way ?? "lifts") === (now.way ?? "lifts")) changed.push(`carries from ${round(was.from)} → ${round(now.from)}${unit}`);
    else changed.push(carryText(now, unit));
  }
  const drawn = group && group.kind !== "carried" ? group.modelledAt : 0;
  if (before.startsAt !== after.startsAt) changed.push(`starts at ${round(before.startsAt ?? drawn)} → ${round(after.startsAt ?? drawn)}${unit}`);
  if (before.spins !== after.spins) changed.push(after.spins ? "spins round and round now" : "turns back and forth now");
  if (JSON.stringify(before.drivenBy) !== JSON.stringify(after.drivenBy)) changed.push(after.drivenBy ? `turns with ${words.nameOf(after.drivenBy.belt)} (pulley ${round(after.drivenBy.diameter)} mm)` : "has steps of its own now");
  if (JSON.stringify(before.pinnedTo) !== JSON.stringify(after.pinnedTo)) {
    // To 0.1 mm, as the card's other numbers, with no comma in thousands, which the list splits on.
    const point = (at: readonly number[]) => `[${at.map((value) => Math.round(value * 10) / 10).join(", ")}]`;
    const [pinWas, pinNow] = [before.pinnedTo, after.pinnedTo];
    if (!pinNow) changed.push("pinned to nothing now");
    // The same group at another point: the point is what changes.
    else if (pinWas?.group === pinNow.group) changed.push(`pinned to ${words.nameOf(pinNow.group)} at ${point(pinWas.at)} → ${point(pinNow.at)} mm`);
    else changed.push(`pinned to ${words.nameOf(pinNow.group)} at ${point(pinNow.at)} mm`);
  }
  if (before.speed !== after.speed) changed.push(after.speed === undefined ? "no speed now" : `runs at ${round(after.speed)} mm/s`);
  const [had, has] = [new Set((before.copies ?? []).map((copy) => copy.id)), after.copies ?? []];
  const added = has.filter((copy) => !had.has(copy.id));
  const gone = [...had].filter((copy) => !has.some((other) => other.id === copy));
  if (added.length > 0) changed.push(`adds ${added.map((copy) => `${copy.name ?? copy.id} at ${copy.at}`).join(", ")}`);
  if (gone.length > 0) changed.push(`takes away ${gone.join(", ")}`);
  return `${words.nameOf(id)}: ${changed.join(", ") || "set again, as it was"}`;
}
