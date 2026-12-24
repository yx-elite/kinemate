import { type ApprovedAsk, AWAY, GROUND, type MoveProfile } from "@kinemate/schema";
import { factsText, numberText, t } from "@kinemate/words";

type Change = ApprovedAsk["changes"][number];

/** Who holds a carried thing, by name: a belt or a moving group, the ground, or away. */
const holder = (name: string) => (name === GROUND ? t("motion.holder.ground") : name === AWAY ? t("motion.holder.away") : name);

/** What an approved step does, as the timeline names it, such as "Stopper 1 to 25 mm" or "Top belt runs". */
function stepText(step: ApprovedAsk["step"]): string {
  const { name } = step;
  if (step.do === "move") return t(step.turns ? "motion.step.turn" : "motion.step.slide", { name, to: numberText(step.to, 1) });
  if (step.do === "run") return step.to === undefined ? t("motion.step.runs", { name }) : t("motion.step.runsTo", { name, station: step.to });
  const { to, at: station } = step;
  if (to === AWAY) return t("motion.step.leaves", { name });
  const goes = to === GROUND ? "setDown" : step.onto ? "onto" : "passes";
  return station === undefined ? t(`motion.step.${goes}`, { name, to }) : t(`motion.step.${goes}At`, { name, to, station });
}

const profileText = (profile: MoveProfile | null) =>
  typeof profile === "object" && profile ? t("ai.approved.ownProfile", { up: Math.round(profile.speedUp * 100), down: Math.round(profile.slowDown * 100) }) : t(`chat.changed.profiles.${profile ?? "smooth"}`);

/** One thing that would change, from what to what, such as "time 0.5 s → 0.3 s". */
function changeText(change: Change, step: ApprovedAsk["step"]): string {
  /** Both values in words. A thing the step doesn't have yet is "nothing". */
  const both = <Value,>({ from, to }: { from: Value | null; to: Value }, words: (value: Value) => string) => ({ from: from === null ? t("ai.approved.nothing") : words(from), to: words(to) });
  const length = (value: number) => (step.do === "move" && step.turns ? t("common.degrees", { value }) : t("common.mm", { value }));
  const point = ([x, y, z]: readonly number[]) => t("ai.approved.point", { x, y, z });
  switch (change.what) {
    case "to": {
      const values = both(change, (value) => (typeof value === "number" ? length(value) : step.do === "pass" ? holder(value) : value));
      return t(step.do === "move" ? "ai.approved.move" : step.do === "run" ? "ai.approved.run" : "ai.approved.pass", values);
    }
    case "at":
      return t("ai.approved.at", both(change, String));
    case "time":
      return t("ai.approved.time", { from: change.from ?? 0, to: change.to });
    case "profile":
      return t("ai.approved.profile", { from: profileText(change.from), to: profileText(change.to) });
    case "axis":
      return t("ai.approved.axis", both(change, point));
    case "origin":
      return t("ai.approved.origin", both(change, point));
    case "travel":
      return t("ai.approved.travel", both(change, length));
  }
}

/**
 * The question Kinora asks before it changes a step the engineer approved, in the engineer's language:
 * what the step does, what would change, and why, in Kinora's own words.
 */
export function approvedQuestion(ask: ApprovedAsk): string {
  const change = ask.changes.length ? factsText(ask.changes.map((one) => changeText(one, ask.step))) : t("ai.approved.remove");
  return t("ai.approved.question", { step: stepText(ask.step), change, why: ask.why });
}
