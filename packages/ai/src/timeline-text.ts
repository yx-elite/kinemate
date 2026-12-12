import { type Belt, type CycleStep, type Group, type MotionFile, type MotionStep, type MoveProfile, motionFromProposal, type Proposal, timing } from "@kinemate/schema";

/** A step of the timeline or of a proposal's draft cycle: what both have, and what only the timeline's steps have. */
type AnyStep = CycleStep | (MotionStep & { approved?: unknown });

const round = (value: number) => Math.round(value * 1000) / 1000;
const seconds = (value: number) => `${round(value)} s`;

/** What moves and its unit, by id, so a step can name it. */
function namesOf(belts: readonly Pick<Belt, "id" | "name">[], groups: readonly Group[]) {
  const names = new Map<string, { name: string; unit?: string; travel?: number }>();
  for (const belt of belts) names.set(belt.id, { name: belt.name });
  for (const group of groups) names.set(group.id, group.kind === "carried" ? { name: group.name } : { name: group.name, unit: group.kind === "slide" ? "mm" : "degrees", travel: group.travel });
  return names;
}

function profileText(profile: MoveProfile): string {
  if (typeof profile === "string") return `${profile} profile`;
  const share = (value: number) => `${Math.round(value * 100)}%`;
  return `own profile: speeds up ${share(profile.speedUp)}, slows down ${share(profile.slowDown)}${profile.soft ? `, soft ${round(profile.soft)}` : ""}`;
}

const startText = (start: AnyStep["start"]) =>
  "first" in start ? "first" : "after" in start ? `after ${start.after}${start.wait ? ` + ${seconds(start.wait)}` : ""}` : `with ${start.with}${start.wait ? ` + ${seconds(start.wait)}` : ""}`;

/**
 * One step on one line: its id, what moves and where to, when it starts, its time and, for the
 * timeline's steps, when it runs in the cycle, its profile, who set it and whether it is approved.
 */
function stepText(step: AnyStep, names: ReturnType<typeof namesOf>, at?: { start: number; end: number }): string {
  const parts: string[] = [];
  if (step.do === "move") {
    const moved = names.get(step.group);
    const unit = moved?.unit ?? "mm";
    const travel = moved?.travel === undefined ? "" : ` (travel 0 to ${round(moved.travel)} ${unit})`;
    parts.push(`${step.id}: ${moved?.name ?? step.group} (${step.group}) moves to ${round(step.to)} ${unit}${travel}`);
  } else {
    const belt = names.get(step.belt);
    const to = "by" in step && step.to ? ` to ${step.to}` : "";
    parts.push(`${step.id}: ${belt?.name ?? step.belt} (${step.belt}) runs${to}`);
  }
  parts.push(startText(step.start));
  const guessed = "by" in step ? step.guess === true : true;
  parts.push(`${seconds(step.time)}${guessed ? " (a guess)" : ""}${at ? `, at ${round(at.start)} to ${round(at.end)} s` : ""}`);
  if ("by" in step) {
    if (step.do === "move") parts.push(profileText(step.profile));
    parts.push(step.by === "you" ? "set by the engineer" : "set by you");
    // Approved steps are the engineer's: Kinora may only move their start.
    if (step.approved) parts.push("approved: only its start may move");
  }
  return `- ${parts.join("; ")}`;
}

/** The timeline's steps, one line each, with when each runs in the cycle. */
function stepLines(steps: readonly MotionStep[], names: ReturnType<typeof namesOf>): { lines: string[]; cycle: number } {
  const { times, cycle } = timing([...steps]);
  return { lines: steps.map((step) => stepText(step, names, times.get(step.id))), cycle };
}

/** A proposal's draft cycle, one step after another, on one line, for the chat so far. */
export function cycleText(proposal: Proposal): string {
  const names = namesOf(proposal.belts, proposal.groups);
  return proposal.cycle.map((step) => stepText(step, names).slice(2)).join(" | ");
}

/**
 * The module's motion as it is now, for the start of every turn: the engineer may have changed the
 * timeline by hand since the last one. Every step of motion.json, one line each, and Kinora's newest
 * draft when it isn't the one accepted. Undefined before there is either.
 */
export function timelineNow(motion: MotionFile | null, newest?: { id: string; proposal: Proposal }): string | undefined {
  const blocks: string[] = [];
  if (motion) {
    const { lines, cycle } = stepLines(motion.steps, namesOf(motion.belts, motion.groups));
    const aim = motion.target === undefined ? "" : `, aiming for ${seconds(motion.target)}`;
    blocks.push(`The timeline now (motion.json, accepted from proposal ${motion.fromProposal}): ${motion.steps.length} steps, a cycle of ${seconds(cycle)}${aim}.\n${lines.join("\n")}`);
  }
  if (newest && newest.id !== motion?.fromProposal) {
    const draft = motionFromProposal(newest.id, newest.proposal);
    const { lines, cycle } = stepLines(draft.steps, namesOf(draft.belts, draft.groups));
    const head = motion ? `Your newest draft, proposal ${newest.id}, not accepted yet` : `The timeline now: nothing accepted yet, so it plays your draft from proposal ${newest.id}`;
    blocks.push(`${head}: ${draft.steps.length} steps, a cycle of ${seconds(cycle)}.\n${lines.join("\n")}`);
  }
  return blocks.length > 0 ? blocks.join("\n\n") : undefined;
}
