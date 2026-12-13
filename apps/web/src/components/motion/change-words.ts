import { type ChangedStep, type MotionFile, type MotionStep, ownerOf } from "@kinemate/schema";
import { round, wordsFor } from "./timeline/words";

/** A profile in a word: its name, or "own" for corners you dragged. */
const profileOf = (step: MotionStep) => (step.do !== "move" ? "" : typeof step.profile === "string" ? step.profile : "own");

/** How many parts, in words: "1 part" or "3 parts". */
const partsText = (count: number) => (count === 1 ? "1 part" : `${count} parts`);

/**
 * Each step a change of Kinora's touched, in one short line, for its card and its line in the chat:
 * what moves, then what changed from before to after, such as "Stopper: time 0.6 → 0.4 s". Names
 * come from `motion`, what moves on the timeline now.
 */
export function changeLines(motion: Pick<MotionFile, "belts" | "groups" | "steps"> | null, steps: readonly ChangedStep[]): string[] {
  const known = [...(motion?.steps ?? []), ...steps.flatMap((step) => [step.before, step.after].filter((one): one is MotionStep => one !== null))];
  const words = wordsFor(motion ?? { belts: [], groups: [] }, known);
  const nameOf = (step: MotionStep) => words.nameOf(ownerOf(step));
  return steps.map(({ before, after }) => {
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
}
