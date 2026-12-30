import { type CarriedCopy, type Carries, type ChangedGroup, type ChangedHides, type ChangedShot, type ChangedStep, GROUND, type MotionFile, type MotionStep, ownerOf, type PinnedTo } from "@kinemate/schema";
import { factsText, locale, numberText, profileText, t } from "@kinemate/words";
import { rowText, type ShotNames, type ShotRow, shotRows, shotsAsk, wholeSays } from "@/components/tour/shot-words";
import { apart, round, wordsFor } from "./timeline/words";

/** Seconds to 0.01 s. */
const seconds = (value: number) => Math.round(value * 100) / 100;

/** A length or an angle with its unit: "25 mm" or "90°". */
const withUnit = (value: string, turns: boolean) => t(turns ? "common.degrees" : "common.mm", { value });
const far = (value: number, turns: boolean) => withUnit(round(value), turns);
/** From how far to how far, such as "25" and "20 mm". */
const farTo = (before: number, after: number, turns: boolean) => {
  const { from, to } = apart(before, after, numberText, 1);
  return { from, to: withUnit(to, turns) };
};

/**
 * A change's reason after "Because". There its first word is in lower case in English, unless it is a name such as
 * "CDQ". Another language has its own rules, so there the reason stays as Kinora wrote it.
 */
export const becauseText = (why: string) => t("chat.change.because", { why: locale().startsWith("en") && /^[A-Z][a-z]/.test(why) ? why.charAt(0).toLowerCase() + why.slice(1) : why });

type Change = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[]; shots: readonly ChangedShot[]; hides?: ChangedHides };

/** Whether a change is to a tour: to its shots, or to what all of it hides. Shots that change along with that are not told apart. */
export const isOfTour = ({ shots, hides }: Pick<Change, "shots" | "hides">) => shots.length > 0 || hides !== undefined;

/** What a change of Kinora's that waits for you says: its headline, and a line for each step or group under it, or a row for each of several shots. One of the whole tour says it all in its headline. */
export function askText({ steps, groups, shots, hides }: Change, names: ShotNames): { headline: string; facts?: string; lines: string[]; rows: ShotRow[] } {
  if (hides) return { headline: wholeSays(hides, names.motion), lines: [], rows: [] };
  if (shots.length === 0) return { headline: t("chat.change.wants"), lines: changeLines(names.motion, steps, groups), rows: [] };
  return { ...shotsAsk(shots, names), lines: [] };
}

/** Each thing a change of Kinora's touched, in one short line. */
export const linesOf = ({ steps, groups, shots, hides }: Change, names: ShotNames): string[] => (hides ? [wholeSays(hides, names.motion)] : shots.length > 0 ? shotRows(shots, names).map(rowText) : changeLines(names.motion, steps, groups));

/** Why, in Kinora's words: a reason for a change to the motion, and what the change of a shot does for the film. */
export const whyText = (change: Pick<Change, "shots" | "hides"> & { why: string }) => (isOfTour(change) ? change.why : becauseText(change.why));

/** That Kinora asks to change the motion, or the tour. */
export const asksText = (change: Pick<Change, "shots" | "hides">) => t(isOfTour(change) ? "chat.change.asks.tour" : "chat.change.asks.motion");

/** Where a step stands among the lines: one that goes comes first, then one that changes, then a new one, so a big change never hides what it takes away. */
const placeOf = ({ before, after }: ChangedStep) => (after === null ? 0 : before === null ? 2 : 1);

/** How many steps of one change have a line. More would push Accept and Reject out of the window: the timeline shows them all. */
const MOST_STEPS = 10;

/**
 * Each step and each group a change of Kinora's touched, in one short line, for its card and its
 * line in the chat: the steps that go, the ones that change, the new ones, and how many more there
 * are after the first ones. A line says what moves, then what changed from before to after, such as
 * "Stopper: time 0.6 → 0.4 s" or "Pop-up: carries from 10 → 12 mm". Names come from `motion`, what
 * moves on the timeline now.
 */
export function changeLines(motion: Pick<MotionFile, "belts" | "groups" | "steps"> | null, steps: readonly ChangedStep[], groups: readonly ChangedGroup[] = []): string[] {
  const known = [...(motion?.steps ?? []), ...steps.flatMap((step) => [step.before, step.after].filter((one): one is MotionStep => one !== null))];
  const words = wordsFor(motion ?? { belts: [], groups: [] }, known);
  const nameOf = (step: MotionStep) => words.nameOf(ownerOf(step));
  const turns = (id: string) => motion?.groups.find((group) => group.id === id)?.kind === "turn";
  const lines = [...steps].sort((a, b) => placeOf(a) - placeOf(b)).slice(0, steps.length > MOST_STEPS + 1 ? MOST_STEPS : undefined).map(({ before, after }) => {
    if (!before && after) return t("chat.changed.newStep", { name: nameOf(after), what: words.what(after), time: t("when.seconds", { seconds: seconds(after.time) }), start: words.start(after) });
    if (before && !after) return t("chat.changed.removed", { name: nameOf(before), what: words.what(before) });
    if (!before || !after) return "";
    const changed: string[] = [];
    if (JSON.stringify(before.start) !== JSON.stringify(after.start)) {
      const whole = words.start(before) === words.start(after);
      changed.push(t("chat.changed.starts", { from: words.start(before, whole), to: words.start(after, whole) }));
    }
    if (before.time !== after.time) changed.push(t("chat.changed.time", apart(before.time, after.time, numberText, 2)));
    if (before.do === "move" && after.do === "move" && before.to !== after.to) changed.push(t("chat.changed.to", farTo(before.to, after.to, turns(after.group))));
    if (before.do === "run" && after.do === "run" && before.to !== after.to) changed.push(after.to === undefined ? t("chat.changed.runsToNone") : t("chat.changed.runsTo", { station: after.to }));
    if (before.do === "pass" && after.do === "pass" && before.to !== after.to) changed.push(t("chat.changed.passes", { from: words.holderOf(before.to), to: words.holderOf(after.to) }));
    if (before.do === "pass" && after.do === "pass" && before.at !== after.at) changed.push(after.at ? t("chat.changed.showsUp", { station: after.at }) : t("chat.changed.stays"));
    if (before.do === "move" && after.do === "move") {
      const profile = apart(before.profile, after.profile, profileText, 0);
      if (profile.from !== profile.to) changed.push(t("chat.changed.profile", profile));
    }
    const glass = after.seeThrough;
    if (glass && JSON.stringify(glass) !== JSON.stringify(before.seeThrough)) changed.push(t("chat.changed.seeThrough", { count: glass.parts.length }));
    return lineOf(nameOf(after), changed);
  });
  const left = steps.length - lines.length;
  return [...lines, ...(left > 0 ? [t("chat.changed.more", { count: left })] : []), ...groups.map((group) => groupLine(motion, words, group))];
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
    else if (was && (was.way ?? "lifts") === (now.way ?? "lifts")) changed.push(t("chat.changed.carriesFrom", farTo(was.from, now.from, turns)));
    else changed.push(carryText(now, turns));
  }
  const drawn = group && group.kind !== "carried" ? group.modelledAt : 0;
  if (before.startsAt !== after.startsAt) changed.push(t("chat.changed.startsAt", farTo(before.startsAt ?? drawn, after.startsAt ?? drawn, turns)));
  if (before.spins !== after.spins) changed.push(t(after.spins ? "chat.changed.spins" : "chat.changed.turns"));
  if (JSON.stringify(before.drivenBy) !== JSON.stringify(after.drivenBy)) changed.push(after.drivenBy ? t("chat.changed.turnsWith", { belt: words.nameOf(after.drivenBy.belt), diameter: round(after.drivenBy.diameter) }) : t("chat.changed.ownSteps"));
  if (JSON.stringify(before.pinnedTo) !== JSON.stringify(after.pinnedTo)) {
    // To 0.1 mm, as the card's other numbers, with no comma in thousands, which the list splits on.
    const point = ([x, y, z]: PinnedTo["at"], decimals = 1) => {
      const written = (value: number) => numberText(value, decimals, { useGrouping: false });
      return t("chat.changed.point", { x: written(x), y: written(y), z: written(z) });
    };
    const [pinWas, pinNow] = [before.pinnedTo, after.pinnedTo];
    if (!pinNow) changed.push(t("chat.changed.pinnedToNothing"));
    // The same group at another point: the point is what changes.
    else if (pinWas?.group === pinNow.group) changed.push(t("chat.changed.pinMoved", { name: words.nameOf(pinNow.group), ...apart(pinWas.at, pinNow.at, point, 1) }));
    else changed.push(t("chat.changed.pinned", { name: words.nameOf(pinNow.group), point: point(pinNow.at) }));
  }
  if (before.speed !== after.speed) changed.push(after.speed === undefined ? t("chat.changed.noSpeed") : t("chat.changed.speed", { speed: round(after.speed) }));
  const [had, has] = [new Map((before.copies ?? []).map((copy) => [copy.id, copy])), after.copies ?? []];
  const called = (copy: CarriedCopy) => copy.name ?? copy.id;
  const added = has.filter((copy) => !had.has(copy.id));
  const gone = [...had.keys()].filter((copy) => !has.some((other) => other.id === copy));
  const copyText = (copy: CarriedCopy) => {
    const at = { name: called(copy), station: copy.at };
    return copy.on === undefined ? t("chat.changed.copyAt", at) : t("chat.changed.copyOn", { ...at, holder: words.holderOf(copy.on) });
  };
  if (added.length > 0) changed.push(t("chat.changed.adds", { copies: factsText(added.map(copyText)) }));
  if (gone.length > 0) changed.push(t("chat.changed.takesAway", { copies: factsText(gone) }));
  for (const copy of has) {
    const old = had.get(copy.id);
    if (!old) continue;
    const name = called(old);
    if (old.at !== copy.at) changed.push(t("chat.changed.copyStartsAt", { name, from: old.at, to: copy.at }));
    // A copy with no holder of its own starts on what holds the thing it copies.
    if (old.on !== copy.on) changed.push(t("chat.changed.copyStartsOn", { name, holder: words.holderOf(copy.on ?? after.on ?? GROUND) }));
    if (called(copy) !== name) changed.push(t("chat.changed.copyNamed", { name, now: called(copy) }));
  }
  return lineOf(words.nameOf(id), changed);
}
