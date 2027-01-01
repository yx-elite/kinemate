import { type ChangedGroup, type ChangedHides, type ChangedShot, type ChangedStep, FIRST_CYCLE, type MotionFile, type RunEvent, type TimelineShow, type TourShot } from "@kinemate/schema";
import { madeTour, tourOfChange } from "@/lib/kinora-shots";

/** The cycle it is in, when that is another one than the module started with. */
type InCycle = { cycle?: string };

/** A change of Kinora's to the motion: its steps and its groups. */
export type MadeMotion = { steps: readonly ChangedStep[]; groups: readonly ChangedGroup[] };
/** Kinora's change that waits for your Accept: one to the motion, which the timeline and the 3D view play as a preview meanwhile, or one to the tour `tour`: to its shots, or to what all of it hides. */
export type PendingChange = MadeMotion & { shots: readonly ChangedShot[]; hides?: ChangedHides; tour: string } & InCycle;

/** A change of the shots of the tour `tour`, or of what all of it `hides`, that went in, or changes to it that you took back, oldest first (`undone`). `made` is the tour made from the motion that the change wrote down, or the last one Kinora's changes did. */
export type TourAct = { kind: "tour"; key: string; tour: string; shots: readonly ChangedShot[]; hides?: readonly ChangedHides[]; made?: readonly TourShot[]; undone?: true } & InCycle;

/**
 * What Kinora does on the timeline as its run goes on, for the page to show: a change acted out by
 * its cursor (a preview while its card waits, or the change itself), steps it chose or a part of
 * the cycle it plays, the tour's shots it changed, or the saved motion that changed: by one change of
 * Kinora's (`made`), as a whole (`after`), or to read again.
 */
export type KinoraAct = ({ kind: "gesture"; key: string; steps: ChangedStep[] } & InCycle) | ({ kind: "show"; key: string; show: TimelineShow } & InCycle) | ({ kind: "motion"; key: string; after?: MotionFile; made?: MadeMotion } & InCycle) | TourAct;

/** The cycle the last turn of `events` is about: the one that was open as you sent its message. */
export function cycleOfTurn(events: readonly RunEvent[]): string {
  const turn = events.findLast((event) => event.type === "turn");
  return (turn?.type === "turn" && turn.cycle) || FIRST_CYCLE;
}
const inCycle = (events: readonly RunEvent[]): InCycle => {
  const cycle = cycleOfTurn(events);
  return cycle === FIRST_CYCLE ? {} : { cycle };
};
/** The cycle the change `id` was made in, or the last of every change without one. */
export function cycleOfChange(events: readonly RunEvent[], id?: string): string {
  const at = events.findLastIndex((event) => event.type === "change-end" && (id === undefined || event.id === id));
  return cycleOfTurn(events.slice(0, at + 1));
}

/** What the new events of a run make Kinora do on the timeline, in order. `before` is every event that came before them. */
export function actsOf(before: readonly RunEvent[], added: readonly RunEvent[], run: string): KinoraAct[] {
  const all = [...before, ...added];
  const tools = new Map(all.flatMap((event) => (event.type === "tool" && event.show ? [[event.id, event.show] as const] : [])));
  return added.flatMap((event, at): KinoraAct[] => {
    const key = `${run}:${before.length + at}`;
    const here = inCycle(all.slice(0, before.length + at));
    // A change to groups alone moves no bar, so the cursor has nothing to act out.
    if (event.type === "change") return event.steps.length > 0 ? [{ kind: "gesture", key, steps: event.steps, ...here }] : [];
    if (event.type === "change-end" && event.result === "applied") {
      if (event.shots) return [{ kind: "tour", key, tour: tourOfChange(event), shots: event.shots, ...(event.hides && { hides: [event.hides] }), ...(event.made && { made: event.made }), ...here }];
      return [{ kind: "motion", key, made: { steps: event.steps ?? [], groups: event.groups ?? [] }, ...here }];
    }
    if (event.type === "undone") {
      const taken = all.flatMap((one, index) => (one.type === "change-end" && one.shots && event.ids.includes(one.id) ? [{ tour: tourOfChange(one), shots: one.shots, hides: one.hides ? [one.hides] : [], where: inCycle(all.slice(0, index)) }] : []));
      return [...new Set(taken.map(({ tour }) => tour))].map((tour) => {
        const made = madeTour(all.slice(0, before.length + at), tour);
        const own = taken.filter((one) => one.tour === tour);
        const hides = own.flatMap((one) => one.hides);
        return { kind: "tour", key: `${key}:${tour}`, tour, shots: own.flatMap(({ shots }) => shots), ...(hides.length > 0 && { hides }), ...(made && { made }), undone: true, ...own[0]!.where };
      });
    }
    const show = event.type === "tool-end" && !event.failed ? tools.get(event.id) : undefined;
    return show ? [{ kind: "show", key, show, ...here }] : [];
  });
}
