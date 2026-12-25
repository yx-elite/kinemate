import type { StepTime, Timing } from "./ai-run.ts";
import { type CameraLine, type SentLine, SHOT_SECONDS, TOUR_SECONDS, type TourShot, type TourTransition } from "./look.ts";

/** How long the camera takes to go from one shot to the next, in seconds. */
export const TOUR_GLIDE = 1.5;
/** How long a fade between two shots takes, in seconds: the picture goes dark, the camera jumps, and it comes back. */
export const TOUR_FADE = 1;

/** How long the tour takes to go into a shot, in seconds, as its `transition` says. */
export const transitionTime = (transition: TourTransition = "glide") => (transition === "cut" ? 0 : transition === "fade" ? TOUR_FADE : TOUR_GLIDE);

/** How long before its step starts a shot's camera gets there, when it can: the move begins in a picture that has settled. */
export const TOUR_SETTLE = 0.5;
/** How much of a long step's move a shot that comes late must still show, in seconds. */
const TOUR_SEEN = 1;
/** The longest a shot stays on past its end so the next one follows it with no jump, in seconds. A longer gap is skipped. */
const TOUR_BRIDGE = 1;

/** Places on the tour's line are kept to the thousandth of a second, so two that differ by less than two of them are the same. */
export const SAME_PLACE = 2e-3;
export const toMs = (seconds: number) => Math.round(seconds * 1000) / 1000 + 0;
/** The loop of the cycle in which the line stands at `line` seconds, the first one 0. What stands before the cycle's start is in the first. */
export const loopOf = (line: number, cycle: number) => Math.floor((Math.max(0, line) + SAME_PLACE) / cycle);

/** What the line needs of the cycle: when each step runs, and how long the cycle is. */
type Cycle = Pick<Timing, "times" | "cycle">;
/** What the line needs of a shot. */
type Shot = Pick<TourShot, "seconds" | "step" | "transition" | "at" | "cycle">;

/**
 * When the camera gets to a shot of a step that runs from `start` to `end` in the cycle, if it can be
 * there at `ready` at the earliest: `at` seconds from the step's start, in the first loop that leaves it
 * the time, or at once while the step has not started or `TOUR_SEEN` of it is still to come. In the
 * cycle's own seconds, counted on from loop to loop.
 */
export function arriveFor({ start, end }: StepTime, ready: number, cycle: number, at = -TOUR_SETTLE): number {
  const early = start + at;
  const late = Math.max(early, start, end - TOUR_SEEN);
  return Math.max(ready, early + Math.ceil((ready - late) / cycle - 1e-9) * cycle);
}

/** Whether a shot is of a step that the cycle no longer has. */
const lost = (shot: Shot, { times }: Cycle) => shot.step !== undefined && !times.has(shot.step);

/** Whether a shot stands where it says: one whose step is gone doesn't, and with no cycle there is no line. */
const stands = (shot: Shot, timing: Cycle) => timing.cycle > 0 && shot.at !== undefined && !lost(shot, timing);

/** Where the line stands as the camera is at a shot that `stands`, in seconds counted on from loop to loop. */
const standsAt = (shot: Shot, { times, cycle }: Cycle) => ((shot.cycle ?? 1) - 1) * cycle + (times.get(shot.step ?? "")?.start ?? 0) + (shot.at ?? 0);

/** `shot` as it stands at `line` seconds: from its step's start, half a second before it or later, or from the start of the loop. */
export function putAt<S extends Shot>(shot: S, line: number, { times, cycle }: Cycle): S {
  const step = times.get(shot.step ?? "");
  if (cycle <= 0 || (shot.step !== undefined && !step)) return shot;
  const [start, lead] = step ? [step.start, TOUR_SETTLE] : [0, 0];
  const loop = Math.max(0, Math.floor((line - start + lead + SAME_PLACE) / cycle));
  const at = toMs(line - start - loop * cycle);
  return shot.at === at && (shot.cycle ?? 1) === loop + 1 ? shot : { ...shot, at, cycle: loop > 0 ? loop + 1 : undefined };
}

/**
 * Where the first shot goes when it doesn't say, and how much shorter it gets. It is there just before
 * its own step. One of no step comes before the first step the tour shows: it and those after it end as
 * the camera sets off for that step. When the cycle leaves too little time before it, the first shot gets
 * shorter, or, when hardly anything of it would be left, they open the first loop and the step's shot
 * waits for the next one.
 */
function openingOf(shots: readonly Shot[], timing: Cycle): { line: number; less: number } {
  const first = shots.findIndex((shot) => stands(shot, timing) || timing.times.has(shot.step ?? ""));
  const step = timing.times.get(shots[first]?.step ?? "");
  if (!step || stands(shots[first]!, timing)) return { line: 0, less: 0 };
  if (first === 0) return { line: step.start - TOUR_SETTLE, less: 0 };
  const lasts = shots.slice(0, first).reduce((sum, shot) => sum + shot.seconds, 0) + shots.slice(1, first + 1).reduce((sum, shot) => sum + transitionTime(shot.transition), 0);
  const over = lasts - (step.start - TOUR_SETTLE);
  return { line: Math.max(0, -over), less: over > 0 && shots[0]!.seconds - over >= TOUR_SECONDS.least ? over : 0 };
}

/**
 * Each of `shots` with where it stands on the line, in the line's order. One that doesn't say follows
 * the one before it: at once, or for a step in the first loop where the camera is in time for it.
 */
function placed<S extends Shot>(shots: readonly S[], timing: Cycle): { shot: S; line: number }[] {
  const opening = openingOf(shots, timing);
  /** When the shot before is over. */
  let over = 0;
  return shots
    .map((one, n) => {
      const shot = n === 0 && opening.less > 0 ? { ...one, seconds: toMs(one.seconds - opening.less) } : one;
      const ready = over + transitionTime(shot.transition);
      const step = timing.times.get(shot.step ?? "");
      const line = stands(shot, timing) ? standsAt(shot, timing) : n === 0 ? opening.line : step ? arriveFor(step, ready, timing.cycle) : ready;
      over = line + shot.seconds;
      return { shot, line };
    })
    .sort((a, b) => a.line - b.line);
}

/**
 * `shots` on the tour's line, in its order, each with its place (`at` and `cycle`). A shot that has one
 * keeps it. One from before shots had places, or one Kinora suggests, gets the place it was always shown
 * at, only nothing waits for it: see `filmOf`. A shot whose step is gone follows the one before it, and is
 * of no step from then on, so it stays there. With no cycle none says a place.
 */
export const onLine = <S extends Shot>(shots: readonly S[], timing: Cycle): S[] =>
  placed(shots, timing).map(({ shot, line }) => putAt(timing.cycle > 0 && lost(shot, timing) ? { ...shot, step: undefined } : shot, line, timing));

/**
 * A shot as a block on the line, in seconds counted on from loop to loop: the camera is there at `from`
 * and sets off at `to`. The way into it lies before it. One that is `covered` has nothing left to show.
 */
export type ShotBlock<S> = { shot: S; from: number; to: number; covered: boolean };

/**
 * The blocks of `shots`, in the line's order. No two overlap: a later one, with its way in, cuts the one
 * before it short, and covers it when nothing of it is left.
 */
export function blocksOf<S extends Shot>(shots: readonly S[], timing: Cycle): ShotBlock<S>[] {
  const blocks = placed(shots, timing).map(({ shot, line }) => ({ shot, from: line, to: line + shot.seconds, covered: false }));
  const seen: typeof blocks = [];
  for (const block of blocks) {
    const leaves = block.from - transitionTime(block.shot.transition);
    while (seen.length > 0 && seen.at(-1)!.from >= leaves - SAME_PLACE) seen.pop()!.covered = true;
    seen.push(block);
  }
  for (const [n, next] of seen.slice(1).entries()) seen[n]!.to = Math.min(seen[n]!.to, next.from - transitionTime(next.shot.transition));
  return blocks;
}

/** The blocks the film shows, in the line's order. */
export const shownBlocks = <S extends Shot>(shots: readonly S[], timing: Cycle): ShotBlock<S>[] => blocksOf(shots, timing).filter(({ covered }) => !covered);

/** Whether the camera goes on from `before` to `block` with no jump, as the gap between them is hardly longer than the way in. */
const follows = <S extends Shot>(before: ShotBlock<S>, block: ShotBlock<S>) => block.from - before.to <= transitionTime(block.shot.transition) + TOUR_BRIDGE + SAME_PLACE;

/**
 * One shot of a film, in the film's seconds: the camera sets out for it at `start`, is there at `arrive`
 * and sets off again at `end`. The first one has no way in. At `arrive` the line stands at `line`.
 */
export type FilmShot<S> = {
  shot: S;
  start: number;
  arrive: number;
  end: number;
  /** When its camera's own move is over: at `end`, or before it when the shot then holds still over a part that no shot shows. */
  done: number;
  line: number;
  /** How the film goes into it, which is not always how the shot says: see `skips`. */
  transition: TourTransition;
  /** Whether the cycle jumps to it from the shot before, over a part that no shot shows. */
  skips: boolean;
};

/** The film of a tour: the shots it shows, in order, and how long it is, in seconds. */
export type Film<S> = { shots: FilmShot<S>[]; length: number };

/**
 * The film of the tour `shots`. The cycle plays on through shots that follow one another: the one before
 * stays on for up to `TOUR_BRIDGE` until the camera must set out for the next. A longer gap is skipped,
 * and the cycle jumps over it: with the fade the next shot asks for, else with a cut, as a camera can't
 * glide while the machine jumps. With `skips` off nothing is skipped: the film goes from the start of a
 * cycle to the end of one, the shot before holds still over each gap, and before the first shot that one
 * does.
 */
export function filmOf<S extends Shot>(shots: readonly S[], timing: Cycle, { skips: jumps = true }: { skips?: boolean } = {}): Film<S> {
  const blocks = shownBlocks(shots, timing);
  const film: FilmShot<S>[] = [];
  for (const [n, block] of blocks.entries()) {
    const [before, last, asked] = [blocks[n - 1], film.at(-1), block.shot.transition ?? "glide"];
    const apart = before !== undefined && !follows(before, block);
    const skips = apart && jumps;
    const transition = skips && asked === "glide" ? "cut" : asked;
    if (last && !skips) last.end = last.arrive + block.from - transitionTime(asked) - last.line;
    if (last && !apart) last.done = last.end;
    const start = last?.end ?? 0;
    const arrive = last ? start + transitionTime(transition) : jumps ? 0 : Math.max(0, block.from);
    const end = arrive + block.to - block.from;
    film.push({ shot: block.shot, start, arrive, end, done: end, line: block.from, transition, skips });
  }
  const [final, over] = [film.at(-1), blocks.at(-1)?.to ?? 0];
  if (final && !jumps && timing.cycle > 0) final.end += Math.ceil((over - SAME_PLACE) / timing.cycle) * timing.cycle - over;
  return { shots: film, length: final?.end ?? 0 };
}

/** Which of a film's shots shows at `t`, from the time the camera sets out for it: its index, or the last one past the end. */
export function shotAt(shots: readonly FilmShot<unknown>[], t: number): number {
  const at = shots.findIndex((shot) => t < shot.end);
  return at === -1 ? shots.length - 1 : at;
}

/** The shot whose stretch of the line plays `t` seconds into a film: in a fade over a skip, the one before plays on until it is dark. */
export function playedAt<T extends FilmShot<unknown>>(shots: readonly T[], t: number): T | undefined {
  const at = Math.max(0, shotAt(shots, t));
  const [before, shot] = [shots[at - 1], shots[at]];
  return before && shot?.skips && t < (shot.start + shot.arrive) / 2 ? before : shot;
}

/** Where the line stands `t` seconds into a film, counted on from loop to loop. */
export function lineAt(shots: readonly FilmShot<unknown>[], t: number): number {
  const shot = playedAt(shots, t);
  return shot ? shot.line + t - shot.arrive : 0;
}

/**
 * What a film shows with the line at `line` seconds: `t`, its own seconds then, and `gap` for a part that
 * no shot shows, which the film skips. In a gap it is the last picture of the shot before, or before the
 * first shot that shot's first. A fade over a skip lies before the shot it goes into, as a way in does.
 */
export function filmAt(shots: readonly FilmShot<unknown>[], line: number): { shot: number; t: number; gap: boolean } {
  const at = shots.findLastIndex(({ start, arrive, line: from }) => from - (arrive - start) <= line + 1e-6);
  const shot = shots[at];
  if (!shot) return { shot: 0, t: shots[0]?.arrive ?? 0, gap: true };
  const t = shot.arrive + line - shot.line;
  return t < shot.end ? { shot: at, t: Math.max(shot.start, t), gap: false } : { shot: at, t: Math.max(shot.arrive, shot.end - 1e-3), gap: true };
}

/** Where a film plays on from with the line at `line` seconds: there, or from a gap at the next shot, and from the start after the last. */
export function playFrom(shots: readonly FilmShot<unknown>[], line: number): number {
  const { shot, t, gap } = filmAt(shots, line);
  return gap && t > 0 ? (shots[shot + 1]?.start ?? 0) : t;
}

/** Where the cycle stands with the line at `line` seconds: it waits at its start before that. */
export const playheadAt = (line: number, cycle: number) => (cycle > 0 ? Math.max(0, line) % cycle : 0);

/** How a film goes round again: when the camera sets off for the first shot, how, whether the cycle jumps back to it, and where the line then stands as it gets there. */
export type Again = Pick<FilmShot<unknown>, "transition" | "skips" | "line"> & { leaves: number };

/**
 * How `film` starts again once it is over. Where its end meets the first shot's place in the next loop,
 * the cycle plays on and the camera goes there as that shot says, off a little sooner or later if need
 * be. Anywhere else the picture fades, and the cycle jumps back.
 */
export function againOf({ shots, length }: Film<Shot>, cycle: number): Again {
  const [first, last] = [shots[0]!, shots.at(-1)!];
  const asked = first.shot.transition ?? "glide";
  const over = last.line + last.end - last.arrive;
  const line = cycle > 0 ? first.line + Math.ceil((over - first.line - SAME_PLACE) / cycle) * cycle : over + transitionTime(asked);
  const leaves = line - transitionTime(asked);
  if (leaves - over <= TOUR_BRIDGE + SAME_PLACE && leaves > last.line + SAME_PLACE) return { leaves: length + leaves - over, transition: asked, skips: false, line };
  return { leaves: length, transition: "fade", skips: true, line: first.line };
}

/**
 * `shots`, which are on the line, with the one at `at` gone into by `transition`. It stays where it is:
 * the shot before it, if it follows that one, stays on for as long as the new way in leaves it, so the
 * cycle never jumps for it.
 */
export function goInto<S extends Shot>(shots: readonly S[], at: number, transition: TourTransition, timing: Cycle): S[] {
  const blocks = shownBlocks(shots, timing);
  const n = blocks.findIndex(({ shot }) => shot === shots[at]);
  const [before, block] = [blocks[n - 1], blocks[n]];
  const lasts = before && block && stands(block.shot, timing) && follows(before, block) ? toMs(block.from - transitionTime(transition) - before.from) : 0;
  return shots.map((shot, k) => (k === at ? { ...shot, transition } : shot === before?.shot && lasts >= SHOT_SECONDS.least ? { ...shot, seconds: lasts } : shot));
}

/**
 * The shots of the film of `shots`, each lasting `pace` times as long, on the line. The machine keeps its
 * own speed, so each shot of a step is there at the same moment of it, in the first loop the camera is in
 * time for. Any other one still follows the one before it at once, or keeps its place after a skip.
 */
export function paced<S extends Shot>(shots: readonly S[], pace: number, timing: Cycle): S[] {
  if (pace === 1) return onLine(shots, timing);
  let over = 0;
  return filmOf(shots, timing).shots.map(({ shot, arrive, end, line, skips }, n) => {
    const ready = over + transitionTime(shot.transition);
    const step = timing.times.get(shot.step ?? "");
    const there = n === 0 ? line : step ? arriveFor(step, ready, timing.cycle, putAt(shot, line, timing).at) : skips ? Math.max(line, ready) : ready;
    const seconds = toMs((end - arrive) * pace);
    over = there + seconds;
    return putAt({ ...shot, seconds }, there, timing);
  });
}

/** What says how a shot is framed. While it stays the same, so does where its camera stands. */
const framed = ({ parts, step, from, move, camera }: TourShot) => JSON.stringify([parts, step, from, move, camera]);

/**
 * The camera line of the tour of `shots` called `name`, as Kinora reads it. `sent` is the line as the page showed it, which
 * says where each camera stood: only shots framed as they were then still stand there. `made` says the tour
 * is the one made from the motion, and `hides` what the whole tour hides.
 */
export function cameraLineOf(shots: readonly TourShot[], timing: Cycle, { name, made, sent, hides }: { name?: string; made: boolean; sent?: SentLine; hides?: string[] }): CameraLine {
  const { cycle } = timing;
  const then = new Map(sent?.shots.map((shot) => [shot.id, framed(shot)]));
  const blocks = blocksOf(shots, timing);
  const seen = blocks.filter(({ covered }) => !covered);
  /** When the film leaves a shot: it stays on over a short gap, until the camera sets off for the next one. */
  const leaves = new Map(seen.map((block, n) => [block, seen[n + 1] && follows(block, seen[n + 1]!) ? seen[n + 1]!.from - transitionTime(seen[n + 1]!.shot.transition) : block.to]));
  const line = blocks.map((block, n) => {
    const { shot: { at: _, ...shot }, from, covered } = block;
    const to = leaves.get(block) ?? block.to;
    const loop = loopOf(from, cycle);
    const starts = toMs(from - loop * cycle);
    const shown = then.get(shot.id) === framed(shot) ? sent!.shown[shot.id] : undefined;
    return { number: n + 1, ...shot, cycle: loop + 1, starts, ends: toMs(starts + to - from), ...(covered && { hidden: true as const }), ...(shown && { shown }) };
  });
  const gapAt = (from: number, to: number) => {
    const loop = loopOf(from, cycle);
    return { cycle: loop + 1, from: toMs(from - loop * cycle), to: toMs(to - loop * cycle) };
  };
  const opens = seen[0]?.from ?? cycle;
  const gaps = seen.flatMap((block, n) => {
    const next = seen[n + 1];
    // Up to the end of the loop it lies in: the line goes on from there, or ends.
    const to = next ? next.from - transitionTime(next.shot.transition) : (loopOf(block.to - SAME_PLACE * 2, cycle) + 1) * cycle;
    return (next ? follows(block, next) : to - block.to <= TOUR_BRIDGE) ? [] : [gapAt(block.to, to)];
  });
  // The film starts at the first shot, so what the cycle does before it is skipped too: all of it in a tour with no shot yet.
  return { format: 1, ...(name && { name }), made, cycle, shots: line, gaps: [...(opens > TOUR_BRIDGE ? [gapAt(0, opens)] : []), ...gaps], ...(hides && { hides }) };
}
