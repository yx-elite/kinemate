import type { ChangedStep, MotionFile, RunEvent, TimelineShow } from "@kinemate/schema";

/**
 * What Kinora does on the timeline as its run goes on, for the page to show: a change acted out by
 * its cursor (a preview while its card waits, or the change itself), steps it chose or a part of
 * the cycle it plays, or the saved motion that changed, given or to read again.
 */
export type KinoraAct = { kind: "gesture"; key: string; steps: ChangedStep[] } | { kind: "show"; key: string; show: TimelineShow } | { kind: "motion"; key: string; after?: MotionFile };

/** What the new events of a run make Kinora do on the timeline, in order. `before` is every event that came before them. */
export function actsOf(before: readonly RunEvent[], added: readonly RunEvent[], run: string): KinoraAct[] {
  const tools = new Map([...before, ...added].flatMap((event) => (event.type === "tool" && event.show ? [[event.id, event.show] as const] : [])));
  return added.flatMap((event, at): KinoraAct[] => {
    const key = `${run}:${before.length + at}`;
    if (event.type === "change") return [{ kind: "gesture", key, steps: event.steps }];
    if (event.type === "change-end" && event.result === "applied") return [{ kind: "motion", key }];
    const show = event.type === "tool-end" && !event.failed ? tools.get(event.id) : undefined;
    return show ? [{ kind: "show", key, show }] : [];
  });
}
