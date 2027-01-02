import { type Linkage, linkage, type PinLoop, pinLoops, type PlayedGroup } from "@kinemate/schema";
import { inEnglish } from "@kinemate/words";
import type { Vec } from "./matrix.ts";

/** What moves in a mechanism: a drive moves some of its joints, and gears, belts and pins move the rest. */
export type Linked = {
  id: string;
  kind: "slide" | "turn";
  axis: Vec;
  origin: Vec;
  from: number;
  to: number;
  /** The joint it rides on. */
  on: string | null;
  follows: { joint: string; ratio: number } | null;
  /** A drive or another joint moves it, and not a pin. */
  driven: boolean;
  /** What it moves is pinned to what `joint` moves, at this point as drawn: that closes a loop of three. */
  pin?: { joint: string; at: Vec } | null;
};
/** How far each joint stands, by its id: mm or degrees from where it is drawn. */
export type JointValues = Record<string, number>;

/** A loop a pin closes, and how far its driver can go before the loop comes apart, in the joints' own values. */
export type Closed = { loop: PinLoop & { driver: string }; linkage: Linkage; reach: readonly [number, number]; round: boolean };
type Mover = Exclude<PlayedGroup, { kind: "carried" }>;

/** The joints as the motion knows them. One that goes all the way round has no end. */
const moverOf = (joint: Linked): Mover => {
  const shared = { id: joint.id, name: joint.id, parts: [joint.id], axis: joint.axis, travel: joint.to - joint.from, modelledAt: -joint.from, ...(joint.on && { on: joint.on }), ...(joint.pin && { pinnedTo: { group: joint.pin.joint, at: joint.pin.at } }) };
  return (joint.kind === "slide" ? { ...shared, kind: "slide" } : { ...shared, kind: "turn", origin: joint.origin, ...(joint.to - joint.from >= 360 && { spins: true }) }) as Mover;
};

const known = new WeakMap<readonly Linked[], { loops: Closed[]; problems: string[] }>();
/** The loops the pins of `joints` close, and what is wrong with a pin. The same joints are worked out once. */
export function loopsOf(joints: readonly Linked[]): { loops: Closed[]; problems: string[] } {
  const found = known.get(joints);
  if (found) return found;
  const movers = new Map(joints.map((joint) => [joint.id, moverOf(joint)]));
  const { loops, problems } = pinLoops(movers, new Set(joints.flatMap(({ id, driven }) => (driven ? [id] : []))));
  const closed = loops.flatMap((loop): Closed[] => {
    if (loop.driver === undefined) return [];
    const driven = { ...loop, driver: loop.driver };
    const at = movers.get(loop.driver)!.modelledAt;
    const worked = linkage(driven, movers);
    return [{ loop: driven, linkage: worked, reach: [worked.reach[0] - at, worked.reach[1] - at], round: worked.round }];
  });
  const answer = { loops: closed, problems: [...problems.map(inEnglish), ...loops.filter(({ driver }) => driver === undefined).map(({ pin }) => `nothing drives the loop that the pin of "${pin}" closes: one of its three joints needs a drive`)] };
  known.set(joints, answer);
  return answer;
}

/** `values` of the joints with a drive, with those of all that gears and pins move. */
export function followed(joints: readonly Linked[], values: JointValues): JointValues {
  const all = { ...values };
  const byRatio = () => {
    for (const { id, follows } of joints) if (follows) all[id] = (all[follows.joint] ?? 0) * follows.ratio;
  };
  byRatio();
  const { loops } = loopsOf(joints);
  if (loops.length === 0) return all;
  const restOf = new Map(joints.map(({ id, from }) => [id, -from]));
  for (const { loop, linkage } of loops) {
    const places = linkage.follow((all[loop.driver] ?? 0) + restOf.get(loop.driver)!);
    loop.followers.forEach((id, k) => (all[id] = places[k]! - restOf.get(id)!));
  }
  byRatio();
  return all;
}
