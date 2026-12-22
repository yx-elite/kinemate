import type { PlayedGroup } from "./playback.ts";
import { cross, dot, jointMove, minus, movedPoint, type Point, STILL, after, unit } from "./moves.ts";

// A pin joins two moving groups at one point, such as a cylinder's rod end on the lever it pushes.
// The pin closes a loop of three slides and turns that move in one plane: one of them is moved by
// its steps (the driver), and the pin moves the other two so the point stays joined. A cylinder on
// a swivel flange is such a loop: the rod slides along the body, the body swings about its pivot
// and the lever turns about its shaft. So are a crank and its rod on a piston, and a four-bar. See
// docs/motion.md.

type Mover = Exclude<PlayedGroup, { kind: "carried" }>;

/** True for a turn with no end stop: one that spins round and round, or turns with its belt. */
export const turnsRound = (group: PlayedGroup): boolean => group.kind === "turn" && (group.spins === true || group.drivenBy !== undefined);

/** A pinned loop that the cycle can move: who drives it and the two the pin moves. */
export type PinLoop = {
  /** The group that names the pin (`pinnedTo`). */
  pin: string;
  /** The point that stays joined, as drawn. */
  at: Point;
  /** Each side's slides and turns, from the pin to where the two sides meet: the pinned group's side, then the other's. */
  sides: [string[], string[]];
  /** The slide or turn with steps or a start of its own, if any: else the loop stands as drawn. */
  driver?: string;
  followers: string[];
  /** The axis of every turn in the loop. */
  normal: Point;
};

/** How far from the same way two directions may be and still count as one, as the sine of the angle: about half a degree. */
const SAME_WAY = 0.01;

/** The slides and turns `id` is mounted on, itself first. */
function chainOf(movers: ReadonlyMap<string, Mover>, id: string): string[] {
  const chain: string[] = [];
  for (let at: string | undefined = id; at !== undefined && movers.has(at) && !chain.includes(at); at = movers.get(at)!.on) chain.push(at);
  return chain;
}

/** The part of `chain` below where it meets `other`: all of it when they meet only at the ground. */
function upTo(chain: readonly string[], other: readonly string[]): string[] {
  const meets = chain.findIndex((id) => other.includes(id));
  return meets < 0 ? [...chain] : chain.slice(0, meets);
}

const quoted = (ids: readonly string[]) => ids.map((id) => `"${id}"`).join(", ");

/**
 * Every pin of the slides and turns `movers` and what is wrong with it, in plain words for Kinora.
 * `moved` names the groups that have steps. Groups mounted in a loop must be refused before this.
 */
export function pinLoops(movers: ReadonlyMap<string, Mover>, moved: ReadonlySet<string>): { loops: PinLoop[]; problems: string[] } {
  const loops: PinLoop[] = [];
  const problems: string[] = [];
  for (const group of movers.values()) {
    if (!group.pinnedTo) continue;
    const { group: to, at } = group.pinnedTo;
    if (to === group.id) {
      problems.push(`"${group.id}" is pinned to itself.`);
      continue;
    }
    if (!movers.has(to)) {
      problems.push(`"${group.id}" is pinned to "${to}", which is no slide or turn.`);
      continue;
    }
    const [one, other] = [chainOf(movers, group.id), chainOf(movers, to)];
    const sides: [string[], string[]] = [upTo(one, other), upTo(other, one)];
    const joints = [...sides[0], ...sides[1]];
    if (joints.length !== 3) {
      problems.push(`"${group.id}" is pinned to "${to}" through ${joints.length} slides and turns (${quoted(joints)}). A pin joins a loop of three, such as a cylinder's rod, its body and the lever it pushes.`);
      continue;
    }
    const turn = joints.map((id) => movers.get(id)!).find((joint) => joint.kind === "turn");
    if (!turn) {
      problems.push(`The loop pinned at "${group.id}" has no turn. It needs one, such as a lever.`);
      continue;
    }
    const normal = unit(turn.axis);
    const flat = joints.every((id) => {
      const joint = movers.get(id)!;
      const axis = unit(joint.axis);
      return joint.kind === "turn" ? Math.hypot(...cross(axis, normal)) <= SAME_WAY : Math.abs(dot(axis, normal)) <= SAME_WAY;
    });
    if (!flat) {
      problems.push(`The loop pinned at "${group.id}" doesn't move in one plane: its turns need one axis, and its slides must move across it.`);
      continue;
    }
    const drivers = joints.filter((id) => {
      const joint = movers.get(id)!;
      return moved.has(id) || joint.startsAt !== undefined || (joint.kind === "turn" && joint.drivenBy !== undefined);
    });
    if (drivers.length > 1) {
      problems.push(`In the loop pinned at "${group.id}", only one group may have steps or a start of its own, but ${quoted(drivers)} do. The pin moves the others.`);
      continue;
    }
    loops.push({ pin: group.id, at, sides, driver: drivers[0], followers: joints.filter((id) => id !== drivers[0]), normal });
  }
  const seen = new Set<string>();
  for (const id of loops.flatMap((loop) => [...loop.sides[0], ...loop.sides[1]])) {
    if (seen.has(id)) problems.push(`"${id}" is in two pinned loops. A slide or turn can be in one only.`);
    seen.add(id);
  }
  return { loops: problems.length > 0 ? [] : loops, problems };
}

/** How far apart, in mm, the two sides of a pin may be and still count as joined. */
const JOINED = 1e-6;
/** How far the driver goes between two solved places, in mm or degrees: small, so the loop never flips to its other way of closing. */
const STEP = 1;
/** The shortest step the driver tries where a step of `STEP` won't close the loop. */
const SHORTEST = STEP / 64;
/** The most a group the pin moves may go for one step of its driver: more means the loop flipped. */
const JUMP = 30;

/** Where the pin puts the groups it moves while the driver stands at a place, and whether the loop closes there. */
export type Linkage = {
  /** The places of the loop's followers, in its order, at the driver's place `at`: where the loop can't close, where it stood at the nearest place it could. */
  follow(at: number): number[];
  /** The places the driver can go and keep the loop closed, lowest and highest. */
  reach: readonly [number, number];
  /** Whether the loop closes all the way round (a driver that spins): `reach` is then one turn. */
  round: boolean;
  /** Each solved place of the driver, with the followers' places there, lowest first. */
  table: readonly { at: number; follow: number[] }[];
};

/**
 * Works out how the pin moves a loop as its driver goes. It starts from the drawing, where the loop
 * is closed, and walks the driver out a little at a time each way, so it keeps the way the drawing
 * closes the loop.
 */
export function linkage(loop: PinLoop & { driver: string }, movers: ReadonlyMap<string, Mover>): Linkage {
  const driver = movers.get(loop.driver)!;
  const round = turnsRound(driver);
  const u = unit(cross(loop.normal, Math.abs(loop.normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(loop.normal, u);
  const sideMove = (side: readonly string[], placeOf: (id: string) => number) => side.reduceRight((move, id) => after(move, jointMove(movers.get(id)!, placeOf(id))), STILL);
  /** How far apart the pin's two sides are, in the plane. */
  const gap = (at: number, follow: readonly number[]): [number, number] => {
    const placeOf = (id: string) => (id === loop.driver ? at : follow[loop.followers.indexOf(id)]);
    const apart = minus(movedPoint(sideMove(loop.sides[0], placeOf), loop.at), movedPoint(sideMove(loop.sides[1], placeOf), loop.at));
    return [dot(apart, u), dot(apart, v)];
  };
  /** The followers' places that close the loop with the driver at `at`, from a guess near them: Newton's way. */
  const solve = (at: number, guess: readonly number[]): number[] | undefined => {
    let follow = [...guess];
    for (let tries = 0; tries < 30; tries++) {
      const [a, b] = gap(at, follow);
      if (Math.hypot(a, b) <= JOINED) return follow.every((place, i) => Math.abs(place - guess[i]) <= JUMP) ? follow : undefined;
      const h = 1e-5;
      const [a0, b0] = gap(at, [follow[0] + h, follow[1]]);
      const [a1, b1] = gap(at, [follow[0], follow[1] + h]);
      const [p, q, r, s] = [(a0 - a) / h, (a1 - a) / h, (b0 - b) / h, (b1 - b) / h];
      const det = p * s - q * r;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return undefined;
      follow = [follow[0] - (s * a - q * b) / det, follow[1] - (p * b - r * a) / det];
    }
    return undefined;
  };
  const drawn = loop.followers.map((id) => movers.get(id)!.modelledAt);
  const start = driver.modelledAt;
  const [low, high] = round ? [start, start + 360] : [0, driver.travel];
  /**
   * Walks the driver from the drawing to `end`, a step at a time, until the loop won't close. Where a
   * step won't close it, such as near a short crank's dead centre, where a follower swings far for
   * a little of the driver, it tries shorter steps first.
   */
  const walk = (end: number) => {
    const found: { at: number; follow: number[] }[] = [];
    let follow = drawn;
    let step = STEP;
    for (let at = start; at !== end; ) {
      const next = end > start ? Math.min(end, at + step) : Math.max(end, at - step);
      const solved = solve(next, follow);
      if (!solved) {
        if (step <= SHORTEST) break;
        step /= 2;
        continue;
      }
      found.push({ at: next, follow: solved });
      [at, follow, step] = [next, solved, STEP];
    }
    return found;
  };
  const table = [...walk(low).reverse(), { at: start, follow: drawn }, ...walk(high)];
  const reach = [table[0].at, table.at(-1)!.at] as const;
  const closedRound = round && reach[1] === high;
  let last: { at: number; follow: number[] } | undefined;
  return {
    reach,
    round: closedRound,
    table,
    follow(at) {
      const place = closedRound ? start + ((((at - start) % 360) + 360) % 360) : Math.min(reach[1], Math.max(reach[0], at));
      if (last?.at === place) return last.follow;
      const next = Math.max(1, table.findIndex((found) => found.at >= place));
      const [a, b] = [table[next - 1], table[Math.min(next, table.length - 1)]];
      const share = b.at === a.at ? 0 : (place - a.at) / (b.at - a.at);
      const guess = a.follow.map((value, i) => value + (b.follow[i] - value) * share);
      last = { at: place, follow: solve(place, guess) ?? guess };
      return last.follow;
    },
  };
}
