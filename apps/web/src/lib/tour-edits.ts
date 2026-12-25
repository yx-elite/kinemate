import { blocksOf, goInto, loopOf, onLine, putAt, SAME_PLACE, type ShotBlock, SHOT_SECONDS, shownBlocks, type Timing, toMs, TOUR_SETTLE, type TourShot, transitionTime, walkOf } from "@kinemate/schema";

type Shots = readonly TourShot[];
type Cycle = Pick<Timing, "times" | "cycle">;
/** A stretch of the tour's line, in seconds counted on from loop to loop. */
export type Stretch = { from: number; to: number };

const { least, most } = SHOT_SECONDS;
/** How long a new shot lasts where nothing else ends it, in seconds. */
const NEW = 10;

/** A shot without the fields that have nothing in them, as the file keeps it. */
function tidy(shot: TourShot): TourShot {
  const { words, parts, step, camera, transition, seeThrough, hides, shows, ...rest } = shot;
  return { ...rest, ...(words?.trim() && { words }), ...(parts?.length && { parts }), ...(step && { step }), ...(camera && { camera }), ...(transition && transition !== "glide" && { transition }), ...(seeThrough && { seeThrough }), ...(hides?.length && { hides }), ...(shows?.length && { shows }) };
}

/** Whether two tours hold the same shots, whatever order their fields are in. */
export function sameShots(a: Shots, b: Shots): boolean {
  const fieldsOf = (shot: TourShot) => JSON.stringify(Object.entries(tidy(shot)).filter(([, value]) => value !== undefined).sort(([one], [other]) => (one < other ? -1 : 1)));
  return a.length === b.length && a.every((shot, at) => shot === b[at] || fieldsOf(shot) === fieldsOf(b[at]!));
}

/** How many shots a tour has, with the points of those that walk: a change that adds or removes one is one undo step of its own, however quick the next. */
export const piecesIn = (shots: Shots): number => shots.reduce((sum, shot) => sum + 1 + (walkOf(shot)?.points.length ?? 0), 0);

const blockOf = (shots: Shots, id: string, timing: Cycle) => blocksOf(shots, timing).find(({ shot }) => shot.id === id);
/** The block the film is on at `line`, not on its way to one. */
const blockAt = (blocks: readonly ShotBlock<TourShot>[], line: number) => blocks.find(({ from, to }) => from <= line + SAME_PLACE && line < to);
/** Where the shot after `block` takes over: when the camera sets off for it. */
function leavesFor(blocks: readonly ShotBlock<TourShot>[], from: number): number | null {
  const next = blocks.find((block) => block.from > from + SAME_PLACE);
  return next ? next.from - transitionTime(next.shot.transition) : null;
}

/**
 * `shots` with the one of the id `id` standing from `from` to `to` on the line, or as long as it was with
 * no `to`. Every other one stays where it is, so a `to` past the next one stops where the camera sets off
 * for it. Where two meet, the later one shows, and of two that start together the one you placed.
 */
export function placeShot(shots: Shots, id: string, { from, to }: { from: number; to?: number }, timing: Cycle): TourShot[] {
  const shot = shots.find((one) => one.id === id);
  if (!shot) return [...shots];
  const others = shots.filter((other) => other !== shot);
  const end = to && Math.min(to, leavesFor(shownBlocks(others, timing), from) ?? to);
  const sized = end === undefined ? shot : { ...shot, seconds: toMs(Math.min(most, Math.max(least, end - from))) };
  return onLine([...others, putAt(sized, from, timing)], timing);
}

/**
 * `shots` with `change` on the one of the id `id`. Another step takes it to that step, in the loop it
 * stands in; with no step it stays where it is. Another way in never moves it. The others stay too.
 */
export function changeShot(shots: Shots, id: string, change: Partial<TourShot>, timing: Cycle): TourShot[] {
  const at = shots.findIndex((shot) => shot.id === id);
  const shot = shots[at];
  if (!shot) return [...shots];
  const next = (change.transition ? goInto(shots, at, change.transition, timing) : shots).map((other, n) => (n === at ? tidy({ ...other, ...change }) : other));
  if (!("step" in change) || change.step === shot.step) return next;
  const line = blockOf(shots, id, timing)!.from;
  const time = timing.times.get(change.step ?? "");
  return placeShot(next, id, { from: time ? loopOf(line, timing.cycle) * timing.cycle + time.start - TOUR_SETTLE : line }, timing);
}

/**
 * `next`, a change made on `line`, with the step of each shot of `own` that `line` had to leave out though the saved
 * motion still has it (`saved`), such as while a draft of Kinora's without it shows. The shot is then back in its place once
 * the draft is gone. One that the change itself moved or gave another camera stays as that made it.
 */
export function withSteps(next: Shots, own: Shots, line: Shots, saved: Cycle): TourShot[] {
  return next.map((shot) => {
    const [was, stood] = [own, line].map((shots) => shots.find(({ id }) => id === shot.id));
    const left = was?.step !== undefined && saved.times.has(was.step) && stood?.step === undefined && shot.step === undefined;
    return left && shot.at === stood?.at && shot.cycle === stood?.cycle && shot.camera === stood?.camera ? { ...shot, step: was.step, at: was.at, cycle: was.cycle } : shot;
  });
}

/**
 * Where a shot added at `line` goes: from there to where the camera sets off for the next one, or to the
 * end of the cycle, but no longer than `NEW`, or than the shot it lands in went on. That one keeps a
 * second. Null with less than a second of room.
 */
export function roomAt(shots: Shots, line: number, timing: Cycle): Stretch | null {
  if (timing.cycle <= 0) return null;
  const blocks = shownBlocks(shots, timing);
  const here = blockAt(blocks, line);
  const from = here ? Math.max(line, here.from + least) : Math.max(0, line);
  const to = leavesFor(blocks, line) ?? Math.max(from + least, (Math.floor(from / timing.cycle) + 1) * timing.cycle);
  return to - from >= least - SAME_PLACE ? { from: toMs(from), to: toMs(Math.min(to, Math.max(here?.to ?? 0, from + NEW))) } : null;
}

/** `shots` with `shot` too, cut to as it starts, in the room `room`. */
export const addShot = (shots: Shots, shot: TourShot, { from, to }: Stretch, timing: Cycle): TourShot[] => placeShot([...shots, { ...shot, transition: "cut" }], shot.id, { from, to }, timing);

/** The shot that can be split at `line`, with where it stands: one that keeps a second on either side. */
export function splitAt(shots: Shots, line: number, timing: Cycle): ShotBlock<TourShot> | null {
  const block = timing.cycle > 0 ? blockAt(shownBlocks(shots, timing), line) : undefined;
  return block && line - block.from >= least - SAME_PLACE && block.to - line >= least - SAME_PLACE ? block : null;
}

/**
 * `shots` with the one at `line` split there in two, the second of the id `newId`: a cut that nobody sees
 * until you change one of them. `cameras` are the camera of each half, so both together
 * are the move that was; without them each half does what the whole did.
 */
export function splitShot(shots: Shots, line: number, newId: string, timing: Cycle, cameras?: readonly [TourShot["camera"], TourShot["camera"]]): TourShot[] {
  const block = splitAt(shots, line, timing);
  if (!block) return [...shots];
  const { shot, from, to } = block;
  const half = (at: 0 | 1) => (cameras ? { ...shot, move: "hold" as const, camera: cameras[at] } : shot);
  const first = shots.map((other) => (other === shot ? half(0) : other));
  return addShot(placeShot(first, shot.id, { from, to: line }, timing), { ...half(1), id: newId }, { from: line, to }, timing);
}

/** Where a copy of the shot `id` goes: right after it, in the room before the next one, or else into the second half of its own time. Null with no room. */
export function roomForCopy(shots: Shots, id: string, timing: Cycle): Stretch | null {
  const blocks = timing.cycle > 0 ? shownBlocks(shots, timing) : [];
  const block = blocks.find(({ shot }) => shot.id === id);
  if (!block) return null;
  const { from, to } = block;
  const next = leavesFor(blocks, from) ?? to + block.shot.seconds;
  if (next - to >= least) return { from: to, to: Math.min(next, to + block.shot.seconds) };
  return to - from >= 2 * least ? { from: toMs((from + to) / 2), to } : null;
}

/** The place in `points` nearest to `line`, within `near` seconds, or null. */
export function snapTo(line: number, points: readonly number[], near: number): number | null {
  const nearest = points.reduce<number | null>((best, point) => (best === null || Math.abs(point - line) < Math.abs(best - line) ? point : best), null);
  return nearest !== null && Math.abs(nearest - line) <= near ? nearest : null;
}

/**
 * What the shot `id` snaps to on the line as you drag it: half a second before its step, as the camera
 * settles, where the shots beside it end and the camera sets off for the next one, the start of each loop, and `more`,
 * such as the playhead. Its start can't be pulled to before `first`, where the shot before it starts: it
 * would lie under that one.
 */
export function snapsOf(shots: Shots, id: string, timing: Cycle, more: readonly number[] = []): { starts: number[]; ends: number[]; first: number } {
  const others = shownBlocks(
    shots.filter((shot) => shot.id !== id),
    timing,
  );
  const own = blockOf(shots, id, timing)?.from ?? 0;
  const shot = shots.find((one) => one.id === id);
  const step = timing.times.get(shot?.step ?? "");
  const loops = [0, 1, 2, 3].map((loop) => loop * timing.cycle);
  const way = transitionTime(shot?.transition);
  return {
    starts: [...loops, ...(step ? loops.map((at) => at + step.start - TOUR_SETTLE) : []), ...others.map(({ to }) => to + way), ...more],
    ends: [...loops.slice(1), ...others.map((block) => block.from - transitionTime(block.shot.transition)), ...more],
    first: Math.max(-TOUR_SETTLE, ...others.flatMap(({ from }) => (from < own ? [from] : []))),
  };
}
