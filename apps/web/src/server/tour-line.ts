import type { PartBoxes } from "@kinemate/ai";
import { above, allTours, boxAround, boxesAround, type CameraLine, cameraLineOf, type ChangedHides, type ChangedShot, cyclesOf, EMPTY_MOTION, isOfCycle, type MotionFile, onLine, sameContents, type SentLine, timing, type Timing, type ToolboxChange, touchedBy, type Tours, type TourShot } from "@kinemate/schema";
import { changeLook, type HeldLock, readCycles, readLook } from "@kinemate/workspace";
import { type FilmLists, tourHiding } from "@/lib/film-hiding";
import { childrenOver } from "@/lib/hidden-paths";
import { changedShots, kinoraShots } from "@/lib/kinora-shots";
import { type Follow, followOf } from "@/lib/tour-follow";
import { changeTour } from "@/lib/tours";

/** A showcase tour of a module now: its id, the name it goes by, its shots on the line of the cycle that plays, whether they are only the ones made from the motion, what the whole tour hides, and where the things stand that a camera follows. */
export type TourNow = { id: string; name?: string; shots: TourShot[]; made: boolean; hides?: string[]; timing: Timing; follow?: Follow };

const cyclesIn = async ({ root, moduleId }: HeldLock) => cyclesOf((await readCycles(root, moduleId)) ?? EMPTY_MOTION).map(({ id }) => id);

/** The showcase tours of every cycle of the module, one at least for each, its main one first. */
export const readTours = async (held: HeldLock): Promise<Tours> => allTours(await readLook(held.root, held.moduleId), await cyclesIn(held));

/** Keeps `tours` as the module's. */
export const saveTours = (held: HeldLock, tours: Tours) => changeLook(held, (look) => ({ ...look, tours }));

/**
 * The tour of the module's cycle `cycle`, which plays as `motion`, that the page `sent`, the one that was open there, or
 * the main one when it sent none: the builder's own shots, or else those made from the motion as they were
 * sent. Undefined while there is no cycle, or the page didn't send any. Throws, in words Kinora can act on,
 * once that tour is deleted, so no other one gets a change meant for it, or a step is gone that a sent shot
 * shows: the page makes that tour anew then, and the old one would be written down in its place. `parts` are
 * the part list's boxes, for a change of the tour.
 */
export async function tourNow(held: HeldLock, cycle: string, motion: MotionFile | null, sent: SentLine | undefined, parts?: PartBoxes): Promise<TourNow | undefined> {
  const tours = (await readTours(held)).filter((tour) => isOfCycle(tour, cycle));
  const tour = sent ? tours.find(({ id }) => id === sent.tour.id) : tours[0];
  if (!tour) throw new Error("The engineer deleted this tour since their message, so nothing changed. Tell them, and ask them to open the tour they mean and send the message from there.");
  const own = tour.shots;
  const [shots, times] = [own ?? (sent?.shots.length ? sent.shots : undefined), timing(motion?.steps ?? [])];
  if (!own && times.cycle > 0 && shots?.some(({ step }) => step !== undefined && !times.times.has(step))) {
    throw new Error("The steps this tour was made from changed since the engineer's message, so Kinemate makes the automatic tour again. Tell the engineer, and ask them to send you the message about the shots once more.");
  }
  if (!shots || !motion || times.cycle <= 0) return undefined;
  return { id: tour.id, name: tour.name ?? sent?.tour.name, shots: onLine(shots, times), made: own === undefined, hides: tour.hides, timing: times, ...(parts && { follow: followIn(motion, parts) }) };
}

/** Where each thing `motion` moves stands as the cycle plays, from the part list's boxes. */
const followIn = (motion: MotionFile, parts: PartBoxes): Follow => followOf(motion, boxesAround(motion.groups, parts), (path) => boxAround([path], parts) ?? null);

/** The camera line of `tour`, as Kinora reads it. */
export const lineOf = (tour: TourNow, sent: SentLine | undefined): CameraLine => cameraLineOf(tour.shots, tour.timing, { name: tour.name, made: tour.made, sent, hides: tour.hides });

/** What Kinora changes in a tour: its shots, or what the whole tour hides. */
export type TourEdit = Pick<ToolboxChange, "shots" | "hiding">;

/** A tour once an edit of Kinora's is made on it: the shots and the hidden parts to keep, and what of it changed. */
export type EditedTour = { lists: FilmLists; changed: ChangedShot[]; hides?: ChangedHides };

/**
 * Kinora's edit made on `tour`. Throws in words Kinora can act on, also when there is no tour to change. A change of
 * what the whole tour hides leaves a tour made from the motion so. `parts` are the paths of the machine's parts, or
 * undefined while the part list can't be read.
 */
export function editTour(tour: TourNow | undefined, { shots: edits, hiding }: TourEdit, parts: readonly string[] | undefined): EditedTour {
  if (!tour) throw new Error("There is no camera line to change yet. It shows on the Motion page, once the machine has a cycle: ask the engineer to open it and send the message from there.");
  if (edits) {
    const { shots, changed } = kinoraShots(tour.shots, edits, tour.timing, tour.follow);
    return { lists: { hides: tour.hides, shots }, changed };
  }
  const { hide = [], show = [] } = hiding ?? {};
  const was: FilmLists = { hides: tour.hides, shots: tour.made ? undefined : tour.shots };
  const childrenOf = childrenOver(parts ?? []);
  const hidden = hide.length > 0 ? tourHiding(was, hide, true, childrenOf) : was;
  const hiddenNow = new Set(hidden.hides);
  if (!parts && show.some((path) => above(path).some((parent) => hiddenNow.has(parent)))) {
    throw new Error("The part list can't be read now, so one part of a hidden sub-assembly can't be shown by itself. Show the whole sub-assembly, or tell the engineer and try again later.");
  }
  const lists = show.length > 0 ? tourHiding(hidden, show, false, childrenOf) : hidden;
  const shown = show.filter(touchedBy(was.hides));
  const hides = { before: was.hides ?? null, after: lists.hides ?? null, ...(shown.length > 0 && { shown }) };
  const changed = changedShots(was.shots ?? [], lists.shots ?? []);
  // The shots stand on the cycle that plays, which may be a draft of Kinora's: they are written down only once one changed.
  return { lists: changed.length > 0 ? lists : { hides: lists.hides }, changed, ...(!sameContents(hides.before, hides.after) && { hides }) };
}

/** Keeps `lists` as the shots of the module's tour `id` and what it hides. */
export const saveLists = async (held: HeldLock, id: string, lists: FilmLists) => saveTours(held, changeTour(await readTours(held), id, lists));
