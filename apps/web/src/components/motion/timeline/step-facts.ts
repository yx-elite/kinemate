import { AWAY, carriedThings, GROUND, type Group, type MotionFile, type MotionStep, type Timing, waitsFor } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { round } from "./words";

/** What moves in a step: a belt, a slide, a turn or a carried thing. Its icon comes from this. */
export const kindOf = (motion: Pick<MotionFile, "groups">, step: MotionStep): Group["kind"] | "belt" => (step.do === "run" ? "belt" : step.do === "pass" ? "carried" : (motion.groups.find((group) => group.id === step.group)?.kind ?? "slide"));

/**
 * What a step does as a small name and a value, such as "Turns" and "30.4° → 36.4°", or "Runs to" and
 * "Station 1". `from` is where its group stood before the step, and `holderOf` names who holds a thing.
 */
export function factOf(motion: Pick<MotionFile, "groups">, step: MotionStep, from: number, holderOf: (id: string) => string): { name: string; value: string } {
  if (step.do === "run") return step.to ? { name: t("timeline.fact.runsTo"), value: step.to } : { name: t("timeline.fact.runs"), value: t("timeline.fact.forward") };
  if (step.do === "pass") {
    if (step.to === AWAY) return { name: t("timeline.fact.leaves"), value: t("timeline.fact.machine") };
    if (step.to === GROUND) return { name: t("timeline.fact.setDown"), value: step.at ?? t("timeline.fact.onGround") };
    return { name: t(carriedThings(motion.groups).some((thing) => thing.id === step.to) ? "timeline.fact.onto" : "timeline.fact.passes"), value: holderOf(step.to) };
  }
  const turns = kindOf(motion, step) === "turn";
  const way = { from: round(from), to: round(step.to) };
  if (step.to === from) return { name: t("timeline.fact.staysAt"), value: t(turns ? "common.degrees" : "common.mm", { value: way.to }) };
  if (turns) return { name: t("timeline.fact.turns"), value: t("timeline.fact.degrees", way) };
  return { name: t(step.to > from ? "timeline.fact.extends" : "timeline.fact.retracts"), value: t("timeline.fact.mm", way) };
}

/** The steps that start after or with the step `id`, the first to start on top: what it sets going. */
export const startedBy = (steps: readonly MotionStep[], { times }: Pick<Timing, "times">, id: string): MotionStep[] => steps.filter((step) => waitsFor(step.start) === id).sort((one, other) => times.get(one.id)!.start - times.get(other.id)!.start);

/** The longest reason that still fits under the card's title, in letters: two short lines. */
const SHORT = 44;
/** Kinora's reason for a step, when it is short enough to stand beside a name, such as "Down to pick": with no full stop, as it is no sentence there. */
export const shortWhy = (step: MotionStep) => (step.why && step.why.length <= SHORT ? step.why.replace(/(?<!\..*)\.$/, "") : undefined);

/** The most columns the speed graph's grid has. */
const COLUMNS = 10;
/**
 * The times where the speed graph's grid has a line, between the start and the end of a move of `time`
 * seconds: even steps of 1, 2 or 5 tenths, hundredths and so on, never more than ten columns.
 */
export function gridTimes(time: number): number[] {
  if (!(time > 0)) return [];
  const least = time / COLUMNS;
  const ten = 10 ** Math.floor(Math.log10(least) + 1e-9);
  const step = [1, 2, 5, 10].map((by) => by * ten).find((by) => by >= least - 1e-9)!;
  return Array.from({ length: Math.ceil(time / step - 1e-9) - 1 }, (_, at) => Number(((at + 1) * step).toPrecision(6)));
}
