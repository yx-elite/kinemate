import { type CameraLine, cameraLineOf, type ChangedShot, type LookFile, type MotionFile, onLine, type SentLine, timing, type Timing, type TourShot } from "@kinemate/schema";
import { changeLook, type HeldLock, readLook } from "@kinemate/workspace";
import { kinoraShots, type ShotEdits } from "@/lib/kinora-shots";

/** The showcase tour of a module now: its shots on the line of the cycle that plays, and whether they are only the ones made from the motion. */
export type TourNow = { shots: TourShot[]; made: boolean; timing: Timing };

/** The builder's own shots, as look.json keeps them, or undefined for a tour made from the motion. */
export const ownShots = async (held: HeldLock) => (await readLook(held.root, held.moduleId)).tour?.shots;

/**
 * The tour of the module whose cycle plays as `motion`: the builder's own shots, or else those made from the
 * motion as the page `sent` them. Undefined while there is no cycle, or the page didn't send any. Throws, in
 * words Kinora can act on, once a step is gone that a sent shot shows: the page makes that tour anew then,
 * and the old one would be written down in its place.
 */
export async function tourNow(held: HeldLock, motion: Pick<MotionFile, "steps"> | null, sent: SentLine | undefined): Promise<TourNow | undefined> {
  const own = await ownShots(held);
  const [shots, times] = [own ?? sent?.shots, timing(motion?.steps ?? [])];
  if (!own && times.cycle > 0 && shots?.some(({ step }) => step !== undefined && !times.times.has(step))) {
    throw new Error("The steps this tour was made from changed since the engineer's message, so Kinemate makes the automatic tour again. Tell the engineer, and ask them to send you the message about the shots once more.");
  }
  return shots && times.cycle > 0 ? { shots: onLine(shots, times), made: own === undefined, timing: times } : undefined;
}

/** The camera line of `tour`, as Kinora reads it. */
export const lineOf = (tour: TourNow, sent: SentLine | undefined): CameraLine => cameraLineOf(tour.shots, tour.timing, { made: tour.made, sent });

/** Kinora's `edits` made on `tour`. Throws in words Kinora can act on, also when there is no tour to change. */
export function editTour(tour: TourNow | undefined, edits: ShotEdits): { shots: TourShot[]; changed: ChangedShot[] } {
  if (!tour) throw new Error("There is no camera line to change yet. It shows on the Motion page, once the machine has a cycle: ask the engineer to open it and send the message from there.");
  return kinoraShots(tour.shots, edits, tour.timing);
}

const withTour = (look: LookFile, shots: readonly TourShot[] | undefined): LookFile => {
  const tour = { ...look.tour, shots: shots && [...shots] };
  return { ...look, tour: Object.values(tour).some((kept) => kept !== undefined) ? tour : undefined };
};

/** Keeps `shots` as the module's own tour, or takes its own shots away for none: then the tour is made from the motion again. */
export const saveShots = (held: HeldLock, shots: readonly TourShot[] | undefined) => changeLook(held, (look) => withTour(look, shots));
