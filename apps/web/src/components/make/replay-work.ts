import { NO_PLAN, type Resolved, resolveSoFar, type Sheet, sheetOf, withStep } from "@kinemate/make";
import type { MakeStory } from "@kinemate/schema";
import { buildOf } from "./ways-in";

// What of a replay takes longer than a picture may: each step of the plan as a machine and as a drawing, and how the parts come in.

/** The seconds the concept moves for, the seconds a step of the plan shows for, less when there are many, the most all of them and all parts take, and how long the finished machine stands. */
export const SHOWS = { concept: 5, step: 2, steps: 11, parts: 7, end: 1.6 };

type Drawn = { machine: Resolved; line: string | null };
export type ReplayWork = { drawn: Drawn[]; build: ReturnType<typeof buildOf> | null };
export type ReplayJob = { story: MakeStory; last: Resolved; hidden: ReadonlySet<string> };
/** First each step of the plan with something to draw. Last the drawing of the machine itself and how it goes together, or null when none of its parts was made. */
export type ReplayAnswer = { drawn: Drawn; sheet: Sheet } | { sheet: Sheet; build: ReplayWork["build"] };

export function* workOutReplay({ story, last, hidden }: ReplayJob): Generator<ReplayAnswer> {
  let was = NO_PLAN;
  for (const { line, change } of story.plan) {
    was = withStep(was, change);
    const { machine } = resolveSoFar(was);
    if (machine && machine.parts.length > 0) yield { drawn: { machine, line }, sheet: sheetOf(machine) };
  }
  const made = new Set(last.parts.map(({ id }) => id));
  yield { sheet: sheetOf(last), build: story.parts.some(({ id }) => made.has(id)) ? buildOf(last, SHOWS.parts, hidden) : null };
}
