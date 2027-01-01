import { type ChangedGroup, type ChangedHides, type ChangedShot, type ChangedStep, FIRST_CYCLE, type RunEvent } from "@kinemate/schema";

/** A change of Kinora's that went in, with what it touched as it went in. */
export type MadeChange = { id: string; cycle: string; steps: ChangedStep[]; groups: ChangedGroup[]; shots: ChangedShot[]; hides?: ChangedHides; tourId?: string; mark?: string };

/** Kinora's changes in a chat that are in the motion or the tour and not undone yet, oldest first. */
export function madeChanges(events: readonly RunEvent[]): MadeChange[] {
  const undone = new Set(events.flatMap((event) => (event.type === "undone" ? event.ids : [])));
  let cycle = FIRST_CYCLE;
  return events.flatMap((event) => {
    if (event.type === "turn") cycle = event.cycle ?? FIRST_CYCLE;
    return event.type === "change-end" && event.result === "applied" && !undone.has(event.id)
      ? [{ id: event.id, cycle, steps: event.steps ?? [], groups: event.groups ?? [], shots: event.shots ?? [], hides: event.hides, tourId: event.tourId, mark: event.mark }]
      : [];
  });
}
