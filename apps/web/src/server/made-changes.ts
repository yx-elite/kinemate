import type { ChangedGroup, ChangedHides, ChangedShot, ChangedStep, RunEvent } from "@kinemate/schema";

/** A change of Kinora's that went in, with what it touched as it went in. */
export type MadeChange = { id: string; steps: ChangedStep[]; groups: ChangedGroup[]; shots: ChangedShot[]; hides?: ChangedHides; tourId?: string; mark?: string };

/** Kinora's changes in a chat that are in the motion or the tour and not undone yet, oldest first. */
export function madeChanges(events: readonly RunEvent[]): MadeChange[] {
  const undone = new Set(events.flatMap((event) => (event.type === "undone" ? event.ids : [])));
  return events.flatMap((event) =>
    event.type === "change-end" && event.result === "applied" && !undone.has(event.id)
      ? [{ id: event.id, steps: event.steps ?? [], groups: event.groups ?? [], shots: event.shots ?? [], hides: event.hides, tourId: event.tourId, mark: event.mark }]
      : [],
  );
}
