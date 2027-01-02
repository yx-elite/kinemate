import { speedAt } from "@kinemate/schema";
import { add, type Vec } from "./matrix.ts";
import { CYLINDERS } from "./stock.ts";

// What a drive has to do, from the work it does: how far all that it moves goes up for a little of its way, and how quickly it must get
// going. So a lever, a toggle or a crank is right at every angle, with no formula for each. Friction in the guides is not in it: the
// reserve is for that.

/** The air, what is left of its force after friction, and how many times the load a cylinder must be able to move. */
export const [BAR, GOOD, RESERVE] = [6, 0.8, 2];
export const G = 9.81;
/** How many places of a move are worked out, and the small step for a slope, in mm or degrees. */
const [LOOKS, LITTLE] = [24, 0.01];
/** How much quicker than on average a smooth move is at its top. */
const TOP = 1000 / Array.from({ length: 1000 }, (_, k) => speedAt((k + 0.5) / 1000, "smooth")).reduce((sum, one) => sum + one, 0);

/** How quickly a smooth move gets going at a share of its time, in mm/s² or degrees/s². */
export const gainAt = (share: number, way: number, time: number) => ((speedAt(share + 0.001, "smooth") - speedAt(share - 0.001, "smooth")) / 0.002) * ((TOP * way) / time ** 2);

/** What weighs something: a point with its kg. */
export type Mass = { kg: number; at: Vec };
/** The eight points that weigh as much as a box and are as hard to turn. `half`: its three ways, each half as long as it is. */
export const boxMass = (kg: number, at: Vec, half: readonly Vec[]): Mass[] => CORNERS.map((corner) => ({ kg: kg / 8, at: half.reduce((sum, way, k) => add(sum, way, corner[k]! / Math.sqrt(3)), at) }));
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z] as const)));

/** One moment of a move: where every mass is with the joint moved on by a little, and how long its cylinder is then, in mm. */
export type Look = (by: number) => { spots: readonly Vec[]; long: number };
/** One move of a drive: how far it goes, in mm or degrees, for how long, and how it looks at a share of its time. */
export type Move = { way: number; time: number; at: (share: number) => Look };
/** What the drive does along its own way: N for a slide, N·mm for each degree of a turn. `slope`: mm of cylinder for each of its own. */
type Work = { force: number; slope: number; long: number };

/** The work at each of the places looked at. */
function worksOf({ way, time, at }: Move, kgs: readonly number[]): Work[] {
  return Array.from({ length: LOOKS + 1 }, (_, k): Work => {
    // A hair inside the move, so the product is held as it is while it moves.
    const share = Math.min(0.999, Math.max(0.001, k / LOOKS));
    const look = at(share);
    // Always inwards: beyond the end of its way a joint may stand still, and everything would look half as quick.
    const inwards = share < 0.5 === way > 0;
    const [a, b] = [look(inwards ? 0 : -2 * LITTLE), look(inwards ? 2 * LITTLE : 0)];
    const rises = kgs.reduce((sum, kg, i) => sum + (kg * G * (b.spots[i]![2] - a.spots[i]![2])) / (2 * LITTLE), 0);
    // kg that move with it, each by the square of how quickly it goes along. mm/s² become m/s² by the 1000.
    const heavy = kgs.reduce((sum, kg, i) => sum + kg * (Math.hypot(...add(b.spots[i]!, a.spots[i]!, -1)) / (2 * LITTLE)) ** 2, 0);
    const quick = gainAt(share, way, time);
    return { force: rises + (heavy * quick) / 1000, slope: (b.long - a.long) / (2 * LITTLE), long: (a.long + b.long) / 2 };
  });
}

/** The most a drive with no cylinder must do over its moves: N, or Nm for one that turns. */
export const mostOf = (moves: readonly Move[], kgs: readonly number[], turns: boolean): number => Math.max(0, ...moves.flatMap((move) => worksOf(move, kgs)).map(({ force }) => Math.abs(turns ? (force * 180) / Math.PI / 1000 : force)));

const area = (d: number) => (Math.PI * d * d) / 4;
type Size = { bore: number; rod: number };
/** The force of a cylinder at `BAR`, its losses taken off: on its whole piston when it pushes, without its rod when it pulls. */
const forceOf = ({ bore, rod }: Size, pushes: boolean) => (area(bore) - (pushes ? 0 : area(rod))) * (BAR / 10) * GOOD;

/** What a cylinder must do, and what one of a size gives for it. */
export type CylinderSum = {
  /** N, the most for one of them, without reserve. */
  need: number;
  /** N, what it gives the way it needs the most. */
  gives: number;
  /** True when it has the reserve everywhere. */
  enough: boolean;
  /** mm/s, over its stroke, and the normal litres of one cycle, for all of them. */
  speed: number;
  air: number;
};

/** The sums of `n` cylinders side by side. Without a `size` the smallest of the list that is strong enough is taken, or the biggest. */
export function cylinderOf(moves: readonly Move[], kgs: readonly number[], n: number, size?: Size): CylinderSum & { size: Size } {
  const all = moves.map((move) => ({ move, works: worksOf(move, kgs) }));
  const needs = all.flatMap(({ works }) => works.flatMap(({ force, slope }) => (Math.abs(slope) < 1e-6 ? [] : [{ force: Math.abs(force / slope) / n, pushes: force / slope > 0 }])));
  const enough = (one: Size) => needs.every(({ force, pushes }) => forceOf(one, pushes) >= RESERVE * force);
  const taken = size ?? CYLINDERS.find(enough) ?? CYLINDERS.at(-1)!;
  // The worst is where the least of its reserve is left.
  const worst = needs.reduce((a, b) => (b.force / forceOf(taken, b.pushes) > a.force / forceOf(taken, a.pushes) ? b : a), { force: 0, pushes: true });
  const ways = all.map(({ move, works }) => ({ way: works.at(-1)!.long - works[0]!.long, time: move.time }));
  return {
    size: taken,
    need: worst.force,
    gives: forceOf(taken, worst.pushes),
    enough: enough(taken),
    speed: Math.max(0, ...ways.map(({ way, time }) => Math.abs(way) / time)),
    air: ways.reduce((sum, { way }) => sum + ((forceOf(taken, way > 0) / ((BAR / 10) * GOOD)) * Math.abs(way) * (BAR + 1) * n) / 1e6, 0),
  };
}
