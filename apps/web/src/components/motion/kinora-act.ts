import type { ChangedGroup, ChangedShot, ChangedStep, MotionFile, RunEvent, TimelineShow, TourShot } from "@kinemate/schema";
import { madeTour, tourOfChange } from "@/lib/kinora-shots";

/** A change of Kinora's to the motion: its steps and its groups. */
export type MadeMotion = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[] };
/** Kinora's change that waits for your Accept: one to the motion, which the timeline and the 3D view play as a preview meanwhile, or one to the shots of the tour `tour`. */
export type PendingChange = MadeMotion & { shots: readonly ChangedShot[]; tour: string };

/** A change of the shots of the tour `tour` that went in, or changes to it that you took back, oldest first (`undone`). `made` is the tour made from the motion that the change wrote down, or the last one Kinora's changes did. */
export type TourAct = { kind: "tour"; key: string; tour: string; shots: readonly ChangedShot[]; made?: readonly TourShot[]; undone?: true };

/**
 * What Kinora does on the timeline as its run goes on, for the page to show: a change acted out by
 * its cursor (a preview while its card waits, or the change itself), steps it chose or a part of
 * the cycle it plays, the tour's shots it changed, or the saved motion that changed: by one change of
 * Kinora's (`made`), as a whole (`after`), or to read again.
 */
export type KinoraAct = { kind: "gesture"; key: string; steps: ChangedStep[] } | { kind: "show"; key: string; show: TimelineShow } | { kind: "motion"; key: string; after?: MotionFile; made?: MadeMotion } | TourAct;

/** What the new events of a run make Kinora do on the timeline, in order. `before` is every event that came before them. */
export function actsOf(before: readonly RunEvent[], added: readonly RunEvent[], run: string): KinoraAct[] {
  const all = [...before, ...added];
  const tools = new Map(all.flatMap((event) => (event.type === "tool" && event.show ? [[event.id, event.show] as const] : [])));
  return added.flatMap((event, at): KinoraAct[] => {
    const key = `${run}:${before.length + at}`;
    // A change to groups alone moves no bar, so the cursor has nothing to act out.
    if (event.type === "change") return event.steps.length > 0 ? [{ kind: "gesture", key, steps: event.steps }] : [];
    if (event.type === "change-end" && event.result === "applied") {
      if (event.shots) return [{ kind: "tour", key, tour: tourOfChange(event), shots: event.shots, ...(event.made && { made: event.made }) }];
      return [{ kind: "motion", key, made: { steps: event.steps ?? [], groups: event.groups ?? [] } }];
    }
    if (event.type === "undone") {
      const taken = all.flatMap((one) => (one.type === "change-end" && one.shots && event.ids.includes(one.id) ? [{ tour: tourOfChange(one), shots: one.shots }] : []));
      return [...new Set(taken.map(({ tour }) => tour))].map((tour) => {
        const made = madeTour(all.slice(0, before.length + at), tour);
        return { kind: "tour", key: `${key}:${tour}`, tour, shots: taken.flatMap((one) => (one.tour === tour ? one.shots : [])), ...(made && { made }), undone: true };
      });
    }
    const show = event.type === "tool-end" && !event.failed ? tools.get(event.id) : undefined;
    return show ? [{ kind: "show", key, show }] : [];
  });
}
