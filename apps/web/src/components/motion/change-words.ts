import { type Carries, type ChangedGroup, type ChangedShot, type ChangedStep, GROUND, type MotionFile, type MotionStep, ownerOf, type PinnedTo } from "@kinemate/schema";
import { factsText, locale, numberText, t } from "@kinemate/words";
import { rowText, type ShotNames, type ShotRow, shotRows, shotsAsk } from "@/components/tour/shot-words";
import { round, wordsFor } from "./timeline/words";

/** A step's profile: its name, or "own" for corners you dragged. */
const profileOf = (step: MotionStep) => (step.do !== "move" ? "" : typeof step.profile === "string" ? step.profile : "own");
const profileText = (profile: ReturnType<typeof profileOf>) => profile && t(`chat.changed.profiles.${profile}`);

/** Seconds to 0.01 s: a change such as 0.2 → 0.15 s must not read as 0.2 → 0.2 s. */
const seconds = (value: number) => Math.round(value * 100) / 100;

/** How far something slides or turns, with its unit: "25 mm" or "90°". */
const far = (value: number, turns: boolean) => t(turns ? "common.degrees" : "common.mm", { value: round(value) });

/**
 * A change's reason after "Because". There its first word is in lower case in English, unless it is a name such as
 * "CDQ". Another language has its own rules, so there the reason stays as Kinora wrote it.
 */
export const becauseText = (why: string) => t("chat.change.because", { why: locale().startsWith("en") && /^[A-Z][a-z]/.test(why) ? why.charAt(0).toLowerCase() + why.slice(1) : why });

type Change = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[]; shots: readonly ChangedShot[] };

/** What a change of Kinora's that waits for you says: its headline, and a line for each step or group under it, or a row for each of several shots. */
export function askText({ steps, groups, shots }: Change, names: ShotNames): { headline: string; facts?: string; lines: string[]; rows: ShotRow[] } {
  if (shots.length === 0) return { headline: t("chat.change.wants"), lines: changeLines(names.motion, steps, groups), rows: [] };
  return { ...shotsAsk(shots, names), lines: [] };
}

/** Each thing a change of Kinora's touched, in one short line. */
export const linesOf = ({ steps, groups, shots }: Change, names: ShotNames): string[] => (shots.length > 0 ? shotRows(shots, names).map(rowText) : changeLines(names.motion, steps, groups));

/** Why, in Kinora's words: a reason for a change to the motion, and what the change of a shot does for the film. */
export const whyText = ({ shots, why }: Pick<Change, "shots"> & { why: string }) => (shots.length > 0 ? why : becauseText(why));

/** That Kinora asks to change the motion, or the tour. */
export const asksText = ({ shots }: Pick<Change, "shots">) => t(shots.length > 0 ? "chat.change.asks.tour" : "chat.change.asks.motion");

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
  const turns = (id: string) => motion?.groups.find((group) => group.id === id)?.kind === "turn";
  const lines = steps.map(({ before, after }) => {
    if (!before && after) return t("chat.changed.newStep", { name: nameOf(after), what: words.what(after), time: t("when.seconds", { seconds: seconds(after.time) }), start: words.start(after) });
    if (before && !after) return t("chat.changed.removed", { name: nameOf(before), what: words.what(before) });
    if (!before || !after) return "";
    const changed: string[] = [];
    if (JSON.stringify(before.start) !== JSON.stringify(after.start)) changed.push(t("chat.changed.starts", { from: words.start(before), to: words.start(after) }));
    if (before.time !== after.time) changed.push(t("chat.changed.time", { from: seconds(before.time), to: seconds(after.time) }));
    if (before.do === "move" && after.do === "move" && before.to !== after.to) changed.push(t("chat.changed.to", { from: round(before.to), to: far(after.to, turns(after.group)) }));
    if (before.do === "run" && after.do === "run" && before.to !== after.to) changed.push(after.to === undefined ? t("chat.changed.runsToNone") : t("chat.changed.runsTo", { station: after.to }));
    if (before.do === "pass" && after.do === "pass" && before.to !== after.to) changed.push(t("chat.changed.passes", { from: words.holderOf(before.to), to: words.holderOf(after.to) }));
    if (before.do === "pass" && after.do === "pass" && before.at !== after.at) changed.push(after.at ? t("chat.changed.showsUp", { station: after.at }) : t("chat.changed.stays"));
    if (profileOf(before) !== profileOf(after)) changed.push(t("chat.changed.profile", { from: profileText(profileOf(before)), to: profileText(profileOf(after)) }));
    const glass = after.seeThrough;
    if (glass && JSON.stringify(glass) !== JSON.stringify(before.seeThrough)) changed.push(t("chat.changed.seeThrough", { count: glass.parts.length }));
    return lineOf(nameOf(after), changed);
  });
  return [...lines, ...groups.map((group) => groupLine(motion, words, group))];
}

/** A name, then what changed about it. */
const lineOf = (name: string, changed: readonly string[]) => t("chat.changed.line", { name, facts: factsText(changed) || t("common.asItWas") });

/** How a slide or turn carries, in words: "lifts from 10 mm" or "pushes from 20 mm". */
const carryText = (carries: Carries, turns: boolean) => t(carries.way === "pushes" ? "chat.changed.pushesFrom" : "chat.changed.liftsFrom", { from: far(carries.from, turns) });

/**
 * A group's change in one line: what it is mounted on now, such as "Gripper: now mounted on Lift",
 * and what it carries, such as "Pop-up: carries from 10 → 12 mm", "Pusher: pushes from 20 mm" or
 * "Pop-up: carries nothing now". A carried thing says who holds it as the cycle starts, and the
 * copies it gains or loses; a slide or turn where it starts and how it turns; a belt its speed.
 */
function groupLine(motion: Pick<MotionFile, "groups"> | null, words: ReturnType<typeof wordsFor>, { id, before, after }: ChangedGroup): string {
  const group = motion?.groups.find((found) => found.id === id);
  const turns = group?.kind === "turn";
  const changed: string[] = [];
  if (before.on !== after.on) {
    if (group?.kind === "carried") changed.push(t("chat.changed.startsOn", { holder: words.holderOf(after.on ?? GROUND) }));
    else changed.push(after.on === undefined ? t("chat.changed.mountedOnNothing") : t("chat.changed.mountedOn", { name: words.nameOf(after.on) }));
  }
  const [was, now] = [before.carries, after.carries];
  if (JSON.stringify(was) !== JSON.stringify(now)) {
    if (!now) changed.push(t("chat.changed.carriesNothing"));
    else if (was && (was.way ?? "lifts") === (now.way ?? "lifts")) changed.push(t("chat.changed.carriesFrom", { from: round(was.from), to: far(now.from, turns) }));
    else changed.push(carryText(now, turns));
  }
  const drawn = group && group.kind !== "carried" ? group.modelledAt : 0;
  if (before.startsAt !== after.startsAt) changed.push(t("chat.changed.startsAt", { from: round(before.startsAt ?? drawn), to: far(after.startsAt ?? drawn, turns) }));
  if (before.spins !== after.spins) changed.push(t(after.spins ? "chat.changed.spins" : "chat.changed.turns"));
  if (JSON.stringify(before.drivenBy) !== JSON.stringify(after.drivenBy)) changed.push(after.drivenBy ? t("chat.changed.turnsWith", { belt: words.nameOf(after.drivenBy.belt), diameter: round(after.drivenBy.diameter) }) : t("chat.changed.ownSteps"));
  if (JSON.stringify(before.pinnedTo) !== JSON.stringify(after.pinnedTo)) {
    // To 0.1 mm, as the card's other numbers, with no comma in thousands, which the list splits on.
    const tenth = (value: number) => numberText(Math.round(value * 10) / 10, 1, { useGrouping: false });
    const point = ([x, y, z]: PinnedTo["at"]) => t("chat.changed.point", { x: tenth(x), y: tenth(y), z: tenth(z) });
    const [pinWas, pinNow] = [before.pinnedTo, after.pinnedTo];
    if (!pinNow) changed.push(t("chat.changed.pinnedToNothing"));
    // The same group at another point: the point is what changes.
    else if (pinWas?.group === pinNow.group) changed.push(t("chat.changed.pinMoved", { name: words.nameOf(pinNow.group), from: point(pinWas.at), to: point(pinNow.at) }));
    else changed.push(t("chat.changed.pinned", { name: words.nameOf(pinNow.group), point: point(pinNow.at) }));
  }
  if (before.speed !== after.speed) changed.push(after.speed === undefined ? t("chat.changed.noSpeed") : t("chat.changed.speed", { speed: round(after.speed) }));
  const [had, has] = [new Set((before.copies ?? []).map((copy) => copy.id)), after.copies ?? []];
  const added = has.filter((copy) => !had.has(copy.id));
  const gone = [...had].filter((copy) => !has.some((other) => other.id === copy));
  if (added.length > 0) changed.push(t("chat.changed.adds", { copies: factsText(added.map((copy) => t("chat.changed.copyAt", { name: copy.name ?? copy.id, station: copy.at }))) }));
  if (gone.length > 0) changed.push(t("chat.changed.takesAway", { copies: factsText(gone) }));
  return lineOf(words.nameOf(id), changed);
}
