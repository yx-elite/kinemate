import { blocksOf, type ChangedShot, dollyOf, FIRST_TOUR, loopOf, onLine, type RunEvent, type ShotEdit, SHOTS_MAX, type Timing, TOUR_SETTLE, type TourShot } from "@kinemate/schema";
import { changeShot, placeShot, sameShots } from "./tour-edits";
import { type Follow, movedAs, takenAlong, wentBy } from "./tour-follow";

type Shots = readonly TourShot[];
type Cycle = Pick<Timing, "times" | "cycle">;
/** What a change of Kinora's sets on each shot: null takes the shot away, and an id the tour doesn't have adds one. */
export type ShotEdits = readonly { id: string; shot: ShotEdit | null }[];

/** Whether two shots, or two missing shots, are the same. */
const sameShot = (a: TourShot | null, b: TourShot | null) => (a && b ? sameShots([a], [b]) : a === b);
/** `edit` as fields of a shot: null takes one away. */
const fieldsOf = (edit: object) => Object.fromEntries(Object.entries(edit).map(([key, value]) => [key, value ?? undefined])) as Partial<TourShot>;

/** The side a camera of its own looks from, for when that camera is taken off: a new shot of Kinora's needn't say it. */
function sideOf(camera: TourShot["camera"]): TourShot["from"] {
  const [at, toward] = !camera ? [[1, 1, 1], [0, 0, 0]] : "points" in camera ? [camera.points[0]!.at, camera.points.at(-1)!.at] : [camera.start.position, camera.start.target];
  const way = at.map((part, axis) => part - toward[axis]!);
  const most = Math.max(...way.map(Math.abs)) || 1;
  const side = way.map((part) => Math.round(part / most)) as TourShot["from"];
  return side.some((part) => part !== 0) ? side : [1, 0, 0];
}

/** Where a change puts a shot on the line. With no `to` the shot lasts as long as before. */
type Place = { from: number; to?: number };
/** The places a change gives its shots, by the shot's id. */
type Asked = Map<string, Place>;

/**
 * `line` with one `edit` of Kinora's on the shot `id`. The time it gives the shot goes into `asked`. `follow` says
 * where things stand: with another step, a camera goes along with the thing it follows, unless the edit gives one.
 */
function edited(line: Shots, { id, shot: edit }: ShotEdits[number], timing: Cycle, asked: Asked, follow?: Follow): TourShot[] {
  asked.delete(id);
  const place = (shots: Shots, at: Place) => {
    asked.set(id, at);
    return placeShot(shots, id, at, timing);
  };
  const was = line.find((shot) => shot.id === id);
  if (edit === null) {
    if (!was) throw new Error(`There is no shot "${id}" to remove.`);
    return line.filter((shot) => shot !== was);
  }
  const { start, cycle, seconds, ...fields } = edit;
  const step = edit.step ? timing.times.get(edit.step) : undefined;
  if (edit.step && !step) throw new Error(`There is no step "${edit.step}" in the cycle.`);
  if (start !== undefined && start >= timing.cycle) throw new Error(`The cycle is ${timing.cycle} s long, so no shot can start at ${start} s. Set "cycle" for a later loop.`);
  if (!was) {
    if (!edit.title || seconds === undefined || (start === undefined && !step)) throw new Error('A new shot needs a "title", its "seconds", and a "start" or a "step".');
    const from = ((cycle ?? 1) - 1) * timing.cycle + (start ?? step!.start - TOUR_SETTLE);
    const shot: TourShot = { from: sideOf(edit.camera ?? undefined), move: "hold", transition: "cut", ...fieldsOf(fields), id, title: edit.title, seconds };
    return place([...line, shot], { from, to: from + seconds });
  }
  const own = dollyOf(was);
  const at = (step: string | null | undefined) => ({ follow, seconds: timing.times.get(step ?? "")?.start ?? 0 });
  const along = own && edit.step !== undefined && edit.camera === undefined && { camera: takenAlong(own, at(was.step), at(edit.step)) };
  const next = changeShot(line, id, { ...fieldsOf(fields), ...along }, timing);
  if (start === undefined && cycle === undefined && seconds === undefined) return next;
  const { from: stands } = blocksOf(next, timing).find(({ shot }) => shot.id === id)!;
  // The loop as the camera line told Kinora.
  const loop = loopOf(stands, timing.cycle);
  const from = start === undefined ? stands + ((cycle ?? loop + 1) - 1 - loop) * timing.cycle : ((cycle ?? loop + 1) - 1) * timing.cycle + start;
  return place(next, { from, ...(seconds !== undefined && { to: from + seconds }) });
}

/** The shots that `after` has otherwise than `before`, in the line's order, those that are gone last. */
export function changedShots(before: Shots, after: Shots): ChangedShot[] {
  const was = new Map(before.map((shot) => [shot.id, shot]));
  const now = new Set(after.map(({ id }) => id));
  const all = [...after.map((shot) => ({ id: shot.id, before: was.get(shot.id) ?? null, after: shot as TourShot | null })), ...before.flatMap((shot) => (now.has(shot.id) ? [] : [{ id: shot.id, before: shot, after: null }]))];
  return all.filter((one) => !sameShot(one.before, one.after));
}

/**
 * Kinora's `edits` made on the tour's `line`, which is on its places (`onLine`): the shots after them, and
 * each one that is different. Every other shot stays where it is. `follow` says where the things stand that a camera
 * follows. Throws, in words Kinora can act on, for a shot or a step that isn't there, and for a change after which
 * some shot no longer shows.
 */
export function kinoraShots(line: Shots, edits: ShotEdits, timing: Cycle, follow?: Follow): { shots: TourShot[]; changed: ChangedShot[] } {
  if (timing.cycle <= 0) throw new Error("There is no cycle yet, so the tour has no line to put a shot on.");
  const asked: Asked = new Map();
  const made = edits.reduce<TourShot[]>((now, edit) => edited(now, edit, timing, asked, follow), [...line]);
  // A shot that grew before the one beside it made room gets the rest of its time now: the order of the edits is no matter.
  const shots = [...asked].reduce((now, [id, at]) => placeShot(now, id, at, timing), made);
  if (shots.length > SHOTS_MAX) throw new Error(`A tour holds ${SHOTS_MAX} shots at most.`);
  const coveredIn = (tour: Shots) => blocksOf(tour, timing).flatMap(({ shot, covered }) => (covered ? [shot] : []));
  const before = new Set(coveredIn(line).map(({ id }) => id));
  const lost = coveredIn(shots).find(({ id }) => !before.has(id));
  if (lost) throw new Error(`"${lost.title}" would not show any more: another shot covers it. Give each shot a stretch of its own.`);
  return { shots, changed: changedShots(line, shots) };
}

/** `line` with each of the shots `changed` as it is after the change, or gone. The page and the helper make a change of Kinora's this way. */
export function withShots(line: Shots, changed: readonly ChangedShot[]): TourShot[] {
  const next = new Map(changed.map(({ id, after }) => [id, after]));
  const known = new Set(line.map(({ id }) => id));
  return [...line.flatMap((shot) => (next.has(shot.id) ? (next.get(shot.id) ?? []) : [shot])), ...changed.flatMap(({ id, after }) => (after && !known.has(id) ? [after] : []))];
}

/** Whether nobody changed a shot between `a` and `b`. Once the cycle changed, any save of the tour puts every shot on its place again: that is no change. */
const untouched = (a: TourShot | null, b: TourShot | null, timing: Cycle) => sameShot(a, b) || (a !== null && b !== null && sameShots(onLine([a], timing), onLine([b], timing)));

/**
 * What a shot goes back to as a change is undone that made it `after`: how it was `before`. Its camera may have
 * gone along with the thing it follows since (`goAlong` in `use-showcase.ts`): then so does the one it gets back,
 * when that follows the same thing from the same step. Undefined when the shot changed since in any other way, to `now`.
 */
function backTo({ before, after }: ChangedShot, now: TourShot | null, timing: Cycle): TourShot | null | undefined {
  if (untouched(now, after, timing)) return before;
  const [was, left] = [before, after].map((shot) => (shot ? dollyOf(shot) : undefined));
  const by = now && wentBy(left, dollyOf(now));
  if (!after || !by || !untouched(now, { ...after, camera: now.camera }, timing)) return undefined;
  return before && was && was.follow === left!.follow && before.step === after.step ? { ...before, camera: movedAs(was, by) } : before;
}

/**
 * What takes back Kinora's changes `made`, oldest first, on the tour's shots `line` as they are kept now: each
 * shot goes back to how it was before the first of them. `clashes` are the titles of those that changed since,
 * or between two of the changes, by the engineer or anyone: those stay as they are, so no edit is lost.
 */
export function undoShots(line: Shots, made: readonly ChangedShot[], timing: Cycle): { back: ChangedShot[]; clashes: string[] } {
  const now = new Map(line.map((shot) => [shot.id, shot]));
  const whole = new Map<string, ChangedShot & { broken: boolean }>();
  for (const one of made) {
    const earlier = whole.get(one.id);
    const before = earlier ? backTo(earlier, one.before, timing) : one.before;
    whole.set(one.id, { ...one, before: before ?? null, broken: Boolean(earlier?.broken) || before === undefined });
  }
  const back: ChangedShot[] = [];
  const clashes: string[] = [];
  for (const { broken, ...one } of whole.values()) {
    const current = now.get(one.id) ?? null;
    const was = broken ? undefined : backTo(one, current, timing);
    if (was === undefined) clashes.push((current ?? one.after ?? one.before)!.title);
    else if (!sameShot(was, current)) back.push({ id: one.id, before: current, after: was });
  }
  return { back, clashes };
}

/** The tour a change of Kinora's touched, by its id: a chat from before there were several doesn't say. */
export const tourOfChange = ({ tourId }: { tourId?: string }) => tourId ?? FIRST_TOUR;

/** The shots made from the motion that Kinora's changes in a chat wrote down last in the tour `id`, also ones you undid since: with all of them taken back, the tour is those again. */
export const madeTour = (events: readonly RunEvent[], id: string): TourShot[] | undefined =>
  events.flatMap((event) => (event.type === "change-end" && event.result === "applied" && event.made && tourOfChange(event) === id ? [event.made] : [])).at(-1);

/**
 * A tour's `own` shots with Kinora's changes `changed` to it, oldest first, taken back, each on the place it had.
 * No `shots` are left once they are those made from the motion again (`made`, see `madeTour`), and there are none for a tour that is made from the motion already. With `clashes` the
 * helper undoes nothing. The page, which hears of an undo once it is done, keeps only those shots as they are.
 */
export function shotsBefore(own: Shots | undefined, changed: readonly ChangedShot[], made: Shots | undefined, timing: Cycle): { shots?: TourShot[]; clashes: string[] } {
  // A change of what the whole tour hides may touch no shot.
  if (changed.length === 0) return { ...(own && { shots: [...own] }), clashes: [] };
  const { back, clashes } = undoShots(own ?? [], changed, timing);
  if (!own) return { clashes };
  const shots = withShots(own, back);
  const now = new Map(shots.map((shot) => [shot.id, shot]));
  const automatic = made?.length === shots.length && made.every((shot) => untouched(shot, now.get(shot.id) ?? null, timing));
  return { ...(!automatic && { shots }), clashes };
}
