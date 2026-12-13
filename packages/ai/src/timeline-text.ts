import { AWAY, type Belt, boxesOf, boxMiddle, type CycleStep, type DrawnBox, GROUND, type Group, type MotionFile, type MotionStep, type MoveProfile, motionFromProposal, movedPoint, moveFrom, ownerOf, placesOf, type Proposal, timing } from "@kinemate/schema";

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

/** A holder of a carried thing, in words: a belt or group with its id, the ground, or away. */
const holderText = (on: string, names: ReturnType<typeof namesOf>) => (on === GROUND ? "the ground (it stays where it is)" : on === AWAY ? "away (out of the machine, out of sight)" : `${names.get(on)?.name ?? on} (${on})`);
/** The same by its id alone, where the names would be said many times over. */
const holderId = (on: string) => (on === GROUND ? "the ground" : on === AWAY ? "away" : on);

/** The part list's boxes, which place the carried things: each part's path and box. */
export type PartBoxes = readonly { path: string; box: DrawnBox }[];

/**
 * What holds each carried thing through the cycle, worked out from the steps as the 3D view plays
 * them, and where it ends: so Kinora plans the next move from where a thing really is, not from
 * where the drawing shows it. With the belts, slides and turns that are mounted or that carry. Nothing
 * when the motion carries nothing and mounts nothing.
 */
function holdersText(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, names: ReturnType<typeof namesOf>, parts?: PartBoxes): string | undefined {
  const lines: string[] = [];
  for (const belt of motion.belts) if (belt.on !== undefined) lines.push(`- ${belt.name} (${belt.id}) is mounted on ${holderId(belt.on)} and moves with it.`);
  for (const group of motion.groups) {
    if (group.kind === "carried") continue;
    if (group.on !== undefined) lines.push(`- ${group.name} (${group.id}) is mounted on ${holderId(group.on)} and moves with it.`);
    if (group.carries) {
      const from = `from ${round(group.carries.from)} ${group.kind === "slide" ? "mm" : "degrees"} of its travel: under that it moves alone`;
      lines.push(
        group.carries.way === "pushes"
          ? `- ${group.name} (${group.id}) pushes what it meets ${from}, and it leaves the thing where it pushed it the moment it starts back.`
          : `- ${group.name} (${group.id}) lifts what stands on it ${from}, and on its way back it sets the thing down at that point.`,
      );
    }
  }
  const carried = new Set(motion.groups.flatMap((group) => (group.kind === "carried" ? [group.id] : [])));
  /** A holder by its id; another carried thing says that the thing goes wherever it goes. */
  const holder = (on: string) => (carried.has(on) ? `${on}, moving with it` : holderId(on));
  const boxes = parts ? boxesOf(motion.groups, parts) : new Map<string, DrawnBox>();
  const places = placesOf(motion, boxes);
  const vector = (values: readonly number[]) => `[${values.map((value) => Math.round(value)).join(", ")}]`;
  for (const group of motion.groups) {
    if (group.kind !== "carried") continue;
    const held = places.held.get(group.id) ?? [];
    const box = boxes.get(group.id);
    const end = places.thing(group.id, places.cycle)!;
    const whereAt = (t: number) => {
      if (!box) return "";
      const now = movedPoint(places.thing(group.id, t)!.move, boxMiddle(box));
      const station = places.stationOf(group.id, t);
      return station ? ` at ${station}` : ` with its middle at ${vector(now)} mm`;
    };
    const story = held.map((stretch, at) => {
      const why = stretch.why === undefined ? "" : motion.steps.some((step) => step.id === stretch.why) ? ` (step ${stretch.why})` : ` (as ${stretch.why} passes its meeting point)`;
      return at === 0 && stretch.from === 0 ? `starts on ${holder(stretch.on)}${whereAt(0)}` : `from ${round(stretch.from)} s on ${holder(stretch.on)}${why}`;
    });
    const ends = end.on === AWAY ? "ends away" : `ends on ${holder(end.on)}${whereAt(places.cycle)}`;
    lines.push(`- ${group.name} (${group.id}): ${[...story, ends].join("; ")}.${box ? "" : " Its place is not known yet: the 3D model has no box for its parts."}`);
  }
  // Two things can't stand in one place: a step is missing, such as the first one leaving.
  for (const clash of places.clashes) {
    const [a, b] = [clash.a, clash.b].map((id) => `${names.get(id)?.name ?? id} (${id})`);
    lines.push(`- Wrong: from ${round(clash.from)} s ${a} and ${b} stand in the same place. Move one on, or pass it away, before the other comes.`);
  }
  if (lines.length === 0) return undefined;
  return `What holds what (worked out from the steps, as the 3D view plays them; a thing keeps its place when it changes hands, and the next step moves it on from there; a thing on another carried thing goes wherever that goes):\n${lines.join("\n")}`;
}

const startText = (start: AnyStep["start"]) =>
  "first" in start ? "first" : "after" in start ? `after ${start.after}${start.wait ? ` + ${seconds(start.wait)}` : ""}` : `with ${start.with}${start.wait ? ` + ${seconds(start.wait)}` : ""}`;

/**
 * One step on one line: its id, what moves and where to, when it starts, its time and, for the
 * timeline's steps, when it runs in the cycle, where its group stands as it starts (`at.from`), its
 * profile, who set it and whether it is approved.
 */
function stepText(step: AnyStep, names: ReturnType<typeof namesOf>, at?: { start: number; end: number; from?: number }): string {
  const parts: string[] = [];
  if (step.do === "move") {
    const moved = names.get(step.group);
    const unit = moved?.unit ?? "mm";
    const travel = moved?.travel === undefined ? "" : ` (travel 0 to ${round(moved.travel)} ${unit})`;
    // Where it starts from shows a move to where the group stands already, such as a lift drawn up.
    const from = at?.from === undefined ? "" : `from ${round(at.from)} `;
    parts.push(`${step.id}: ${moved?.name ?? step.group} (${step.group}) moves ${from}to ${round(step.to)} ${unit}${travel}`);
  } else if (step.do === "pass") {
    parts.push(`${step.id}: ${names.get(step.thing)?.name ?? step.thing} (${step.thing}) passes to ${holderText(step.to, names)}${step.at ? `, showing up at ${step.at}` : ""}`);
  } else {
    const belt = names.get(step.belt);
    parts.push(`${step.id}: ${belt?.name ?? step.belt} (${step.belt}) runs${step.to ? ` to ${step.to}` : ""}`);
  }
  parts.push(startText(step.start));
  const guessed = "by" in step ? step.guess === true : true;
  parts.push(`${seconds(step.time)}${guessed ? " (a guess)" : ""}${at ? `, at ${round(at.start)} to ${round(at.end)} s` : ""}`);
  if ("by" in step) {
    if (step.do === "move") parts.push(profileText(step.profile));
    // "You" would read as the engineer once Kinora repeats it to them.
    parts.push(step.by === "you" ? "set by the engineer" : "set by Kinora");
    // Approved steps are the engineer's: Kinora may only move their start.
    if (step.approved) parts.push("approved: only its start may move");
    const glass = step.seeThrough;
    if (glass) parts.push(`${glass.parts.length === 1 ? "1 part turns" : `${glass.parts.length} parts turn`} see-through while it plays (${glass.accepted ? "accepted" : "proposed, not accepted yet"})`);
  }
  return `- ${parts.join("; ")}`;
}

/** The timeline's steps, one line each, with when each runs in the cycle and where each move starts from, then what holds what. */
function stepLines(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, names: ReturnType<typeof namesOf>, parts?: PartBoxes): { lines: string[]; cycle: number } {
  const { times, cycle } = timing([...motion.steps]);
  const lines = motion.steps.map((step) => stepText(step, names, { ...times.get(step.id)!, from: step.do === "move" ? moveFrom(motion, times, step.id) : undefined }));
  const holders = holdersText(motion, names, parts);
  return { lines: holders ? [...lines, holders] : lines, cycle };
}

/** A proposal's draft cycle, one step after another, on one line, for the chat so far. */
export function cycleText(proposal: Proposal): string {
  const names = namesOf(proposal.belts, proposal.groups);
  return proposal.cycle.map((step) => stepText(step, names).slice(2)).join(" | ");
}

/**
 * The module's motion as it is now, for the start of every turn: the engineer may have changed the
 * timeline by hand since the last one. Every step of motion.json, one line each, what holds each
 * carried thing through the cycle (placed by `parts`, the part list's boxes), and Kinora's newest
 * draft when it isn't the one accepted. Undefined before there is either.
 */
export function timelineNow(motion: MotionFile | null, newest?: { id: string; proposal: Proposal }, parts?: PartBoxes): string | undefined {
  const blocks: string[] = [];
  if (motion) {
    const { lines, cycle } = stepLines(motion, namesOf(motion.belts, motion.groups), parts);
    const aim = motion.target === undefined ? "" : `, aiming for ${seconds(motion.target)}`;
    blocks.push(`The timeline now (motion.json, accepted from proposal ${motion.fromProposal}): ${motion.steps.length} steps, a cycle of ${seconds(cycle)}${aim}.\n${lines.join("\n")}`);
  }
  if (newest && newest.id !== motion?.fromProposal) {
    const draft = motionFromProposal(newest.id, newest.proposal);
    const { lines, cycle } = stepLines(draft, namesOf(draft.belts, draft.groups), parts);
    const head = motion ? `Your newest draft, proposal ${newest.id}, not accepted yet` : `The timeline now: nothing accepted yet, so it plays your draft from proposal ${newest.id}`;
    blocks.push(`${head}: ${draft.steps.length} steps, a cycle of ${seconds(cycle)}.\n${lines.join("\n")}`);
  }
  return blocks.length > 0 ? blocks.join("\n\n") : undefined;
}

/**
 * The steps the engineer chose on the timeline and sent with their message, as structured context:
 * each step's own fields as the timeline has them, with what it moves and when it runs. Steps that
 * aren't on the timeline, or in the draft that plays, are left out. Undefined when none is left.
 */
export function chosenText(motion: Pick<MotionFile, "belts" | "groups" | "steps"> | null, ids: readonly string[]): string | undefined {
  if (!motion || ids.length === 0) return undefined;
  const names = namesOf(motion.belts, motion.groups);
  const { times } = timing([...motion.steps]);
  const chosen = ids.flatMap((id) => {
    const step = motion.steps.find((found) => found.id === id);
    if (!step) return [];
    const at = times.get(id)!;
    return [{ ...step, name: names.get(ownerOf(step))?.name, starts: round(at.start), ends: round(at.end) }];
  });
  if (chosen.length === 0) return undefined;
  const which = chosen.length === 1 ? "this step" : `these ${chosen.length} steps`;
  return `The engineer chose ${which} on the timeline, and the message is about ${chosen.length === 1 ? "it" : "them"}. Change only ${chosen.length === 1 ? "it" : "them"}, with the step tools:\n\`\`\`json\n${JSON.stringify(chosen, null, 1)}\n\`\`\``;
}
