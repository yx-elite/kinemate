import { type Carries, type ChangedGroup, type ChangedStep, GROUND, type MotionFile, type MotionStep, ownerOf } from "@kinemate/schema";
import { round, wordsFor } from "./timeline/words";

/** A profile in a word: its name, or "own" for corners you dragged. */
const profileOf = (step: MotionStep) => (step.do !== "move" ? "" : typeof step.profile === "string" ? step.profile : "own");

/** How many parts, in words: "1 part" or "3 parts". */
const partsText = (count: number) => (count === 1 ? "1 part" : `${count} parts`);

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
    if (!before && after) return `${nameOf(after)}: new step, ${words.what(after)}, ${round(after.time)} s, ${words.start(after)}`;
    if (before && !after) return `${nameOf(before)}: step removed (${words.what(before)})`;
    if (!before || !after) return "";
    const unit = (step: MotionStep) => words.what(step).replace(/^.* to [\d.,]+/, "");
    const changed: string[] = [];
    if (JSON.stringify(before.start) !== JSON.stringify(after.start)) changed.push(`starts ${words.start(before)} → ${words.start(after)}`);
    if (before.time !== after.time) changed.push(`time ${round(before.time)} → ${round(after.time)} s`);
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
 * "Pop-up: carries nothing now". A carried thing says who holds it as the cycle starts.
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
  return `${words.nameOf(id)}: ${changed.join(", ") || "set again, as it was"}`;
}
