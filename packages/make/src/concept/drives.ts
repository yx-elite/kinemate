import { boxMass, cylinderOf, type Mass, mostOf, type Move } from "../effort.ts";
import { add, point, type Vec } from "../matrix.ts";
import type { Mechanism, Mover } from "./mechanism.ts";
import { posesOf, type Stand } from "./stand.ts";
import { solidsOf } from "./solids.ts";

/** What a drive has to do in the cycle, and the cylinder it takes. Worked out by this program, never by the AI. */
export type DriveSum = {
  joint: string;
  name: string;
  by: NonNullable<Mover["drive"]>["by"];
  n: number;
  /** The most it must push, pull or turn, without reserve: N, or Nm for a drive that turns. */
  need: number;
  unit: "N" | "Nm";
  /** `bore` is null when the biggest of the list is too small. `gives` N, `speed` mm/s, `air` normal litres for one cycle. */
  cylinder: { bore: number | null; stroke: number; gives: number; speed: number; air: number } | null;
};

const massesOf = (mechanism: Mechanism): (Mass & { id: string })[] =>
  mechanism.bodies.flatMap((body) => {
    const solids = body.kg > 0 ? solidsOf(body) : [];
    return solids.flatMap(({ at, ways, half }) => boxMass(body.kg / solids.length, at, ways.map((way, k) => way.map((x) => x * half[k]!) as Vec)).map((mass) => ({ ...mass, id: body.id })));
  });

/** How long a joint's cylinder is between its two ends. */
function lengthOf(mechanism: Mechanism, joint: Mover, stand: Stand): number {
  const poses = posesOf(mechanism, stand);
  const base = mechanism.joints.find(({ id }) => id === joint.on)?.body;
  const { from, to } = joint.drive!;
  return Math.hypot(...add(point(poses.get(joint.body)!, to!), base ? point(poses.get(base)!, from!) : from!, -1));
}

/** What each drive of the cycle has to do. */
export function drivesOf(mechanism: Mechanism, at: (seconds: number) => Stand): DriveSum[] {
  const masses = massesOf(mechanism);
  const kgs = masses.map(({ kg }) => kg);
  return mechanism.joints.flatMap((joint): DriveSum[] => {
    const { drive } = joint;
    if (!drive) return [];
    const cylinder = drive.by === "cylinder";
    const moves = mechanism.acts.flatMap((act): Move[] => {
      if (!("joint" in act) || act.joint !== joint.id) return [];
      const way = act.to - at(act.start).values[joint.id]!;
      if (way === 0) return [];
      return [
        {
          ...{ way, time: act.time },
          at: (share) => {
            const stand = at(act.start + act.time * share);
            return (by) => {
              const next = { ...stand, values: { ...stand.values, [joint.id]: stand.values[joint.id]! + by } };
              const poses = posesOf(mechanism, next);
              return { spots: masses.map(({ id, at }) => point(poses.get(id)!, at)), long: cylinder ? lengthOf(mechanism, joint, next) : 0 };
            };
          },
        },
      ];
    });
    const shared = { joint: joint.id, name: joint.name, by: drive.by, n: drive.n };
    if (!cylinder) return [{ ...shared, need: mostOf(moves, kgs, joint.kind === "turn"), unit: joint.kind === "turn" ? "Nm" : "N", cylinder: null }];
    const { size, need, gives, enough, speed, air } = cylinderOf(moves, kgs, drive.n);
    const ends = [joint.from, joint.to].map((value) => lengthOf(mechanism, joint, { values: { [joint.id]: value }, held: {} }));
    return [{ ...shared, need, unit: "N", cylinder: { bore: enough ? size.bore : null, stroke: Math.max(...ends) - Math.min(...ends), gives, speed, air } }];
  });
}
