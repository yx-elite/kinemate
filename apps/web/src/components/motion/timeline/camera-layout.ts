import { blocksOf, filmOf, type Timing, type TourShot, type TourTransition, transitionTime } from "@kinemate/schema";

type Cycle = Pick<Timing, "times" | "cycle">;

/** A shot on the row of one cycle, in that cycle's seconds, with its number in the tour. */
export type ShotBar = {
  shot: TourShot;
  n: number;
  /** Where it stands on this row, cut off at the cycle's ends. */
  from: number;
  to: number;
  /** Whether it starts and ends here, not in the cycle before or after. */
  starts: boolean;
  ends: boolean;
  /** Nothing of it shows in the film: the shot after it, with its way in, takes all its time. */
  covered: boolean;
};

/** How the film goes into the shot `id`, on the row: the stretch it takes, and whether the cycle jumps there over a part no shot shows. */
export type WayIn = { id: string; way: TourTransition; from: number; to: number; skips: boolean };

export type Lane = { bars: ShotBar[]; ways: WayIn[]; /** The parts that no shot shows, which the film skips. */ gaps: { from: number; to: number }[] };

/** How many cycles the shots stand in, at least one. */
export const cyclesOf = (shots: readonly TourShot[], timing: Cycle) => Math.max(1, ...blocksOf(shots, timing).map(({ to }) => Math.ceil(to / (timing.cycle || 1) - 1e-6)));

/** The row of the camera in the loop `cycle`, counted from 1: what the film shows there, how it goes from shot to shot, and what it skips. */
export function laneOf(shots: readonly TourShot[], timing: Cycle, cycle: number): Lane {
  if (timing.cycle <= 0) return { bars: [], ways: [], gaps: [] };
  const zero = (cycle - 1) * timing.cycle;
  /** A stretch of the line as this row shows it, or null for one of another loop. */
  const here = (from: number, to: number) => {
    const cut = { from: Math.max(0, from - zero), to: Math.min(timing.cycle, to - zero) };
    return cut.to > cut.from ? { ...cut, starts: from >= zero - 1e-6, ends: to <= zero + timing.cycle + 1e-6 } : null;
  };
  const film = filmOf(shots, timing).shots.map(({ shot, line, arrive, end, transition, skips }) => ({ shot, from: line, to: line + end - arrive, transition, skips }));
  const covered = blocksOf(shots, timing).filter((block) => block.covered);
  const number = new Map(shots.map((shot, at) => [shot, at + 1]));
  const bars = [...film.map((one) => ({ ...one, covered: false })), ...covered].flatMap(({ shot, from, to, covered }) => {
    const cut = here(from, to);
    return cut ? [{ shot, n: number.get(shot) ?? shots.findIndex(({ id }) => id === shot.id) + 1, ...cut, covered }] : [];
  });
  const ways = film.slice(1).flatMap(({ shot, from, transition, skips }): WayIn[] => {
    const at = from - zero;
    const long = transitionTime(transition);
    return at > 0 && at - long < timing.cycle ? [{ id: shot.id, way: transition, from: Math.max(0, at - long), to: Math.min(timing.cycle, at), skips }] : [];
  });
  /** Where the film is over a part of the line, and where it goes on from there: around every skip, and before the first shot and after the last. */
  const edges = [0, ...film.flatMap(({ from, to, transition, skips }, at) => (at === 0 || skips ? [from - (at > 0 ? transitionTime(transition) : 0), to] : [null, to])), Infinity];
  const gaps = [];
  for (let at = 0; at < edges.length; at += 2) {
    const [from, to] = [edges[at]!, edges[at + 1]];
    const cut = to === null || to === undefined ? null : here(from, to);
    if (cut && cut.to - cut.from > 0.05) gaps.push({ from: cut.from, to: cut.to });
  }
  return { bars, ways, gaps };
}

/** How much of a shot its bar has the room to show, by its width in pixels: its picture, move and words beside it; its start and end too; its icon on the picture; or the picture alone. */
export type Room = "both" | "words" | "title" | "icon" | "picture";
export function roomFor(width: number, title: string): Room {
  if (width >= 260) return "both";
  if (width >= 170) return "words";
  if (width - 26 >= title.length * 5.9) return "title";
  return width >= 22 ? "icon" : "picture";
}
