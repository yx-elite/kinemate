import type { ChangedGroup, ChangedStep, MotionFile, RunEvent, TimelineShow } from "@kinemate/schema";

/** Kinora's change that waits for your Accept: its steps and its groups, which the timeline and the 3D view play as a preview meanwhile. */
export type PendingChange = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[] };

/**
 * What Kinora does on the timeline as its run goes on, for the page to show: a change acted out by
 * its cursor (a preview while its card waits, or the change itself), steps it chose or a part of
 * the cycle it plays, or the saved motion that changed: by one change of Kinora's (`made`), as a
 * whole (`after`), or to read again.
 */
export type KinoraAct = { kind: "gesture"; key: string; steps: ChangedStep[] } | { kind: "show"; key: string; show: TimelineShow } | { kind: "motion"; key: string; after?: MotionFile; made?: PendingChange };

/** What the new events of a run make Kinora do on the timeline, in order. `before` is every event that came before them. */
export function actsOf(before: readonly RunEvent[], added: readonly RunEvent[], run: string): KinoraAct[] {
  const tools = new Map([...before, ...added].flatMap((event) => (event.type === "tool" && event.show ? [[event.id, event.show] as const] : [])));
  return added.flatMap((event, at): KinoraAct[] => {
    const key = `${run}:${before.length + at}`;
    // A change to groups alone moves no bar, so the cursor has nothing to act out.
    if (event.type === "change") return event.steps.length > 0 ? [{ kind: "gesture", key, steps: event.steps }] : [];
    if (event.type === "change-end" && event.result === "applied") return [{ kind: "motion", key, made: { steps: event.steps ?? [], groups: event.groups ?? [] } }];
    const show = event.type === "tool-end" && !event.failed ? tools.get(event.id) : undefined;
    return show ? [{ kind: "show", key, show }] : [];
  });
}
