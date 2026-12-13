import { along, type MotionFile, type MotionStep, type Timing, timing } from "@kinemate/schema";
import { Matrix4, Vector3 } from "three";

/**
 * Where each moving group stands at a time of the cycle, as a move from where the drawing shows
 * it, in the drawing's own frame (metres, as the model file is). Slides and turns go from step to
 * step with their motion profile; a carried group, such as the pallets, rides its belt to a
 * station while the belt runs. It is a pure sum, so any time gives the same answer, played or
 * dragged to.
 */
export type Cycle = { motion: MotionFile; timing: Timing };

/** The cycle of a motion file, worked out once. */
export const cycleOf = (motion: MotionFile): Cycle => ({ motion, timing: timing(motion.steps) });

type Move = Extract<MotionStep, { do: "move" }>;
type Run = Extract<MotionStep, { do: "run" }>;

/** A unit vector along a direction in mm. */
const unit = (direction: readonly number[]) => new Vector3(...direction).normalize();

/**
 * Each group's move at `t` seconds into the cycle, as a matrix in the drawing's frame, by group id.
 * `centres` are the middles of the carried groups as drawn, in mm: a pallet rides to a station by
 * its middle. A group that stands where the drawing shows it at `t` is left out.
 */
export function posesAt({ motion, timing: { times } }: Cycle, t: number, centres: ReadonlyMap<string, Vector3>): Map<string, Matrix4> {
  const poses = new Map<string, Matrix4>();
  const inOrder = <Step extends MotionStep>(steps: Step[]) => steps.sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start);
  for (const group of motion.groups) {
    if (group.kind === "carried") {
      const centre = centres.get(group.id);
      const belt = motion.belts.find((found) => found.id === group.on);
      if (!centre || !belt) continue;
      const runs = inOrder(motion.steps.filter((found): found is Run => found.do === "run" && found.belt === belt.id));
      const shift = carriedAt(t, runs, times, unit(belt.direction), centre, motion.stations);
      if (shift !== 0) poses.set(group.id, new Matrix4().makeTranslation(unit(belt.direction).multiplyScalar(shift / 1000)));
      continue;
    }
    const moves = inOrder(motion.steps.filter((found): found is Move => found.do === "move" && found.group === group.id));
    const by = placeAt(t, moves, times, group.modelledAt) - group.modelledAt;
    if (by === 0) continue;
    const axis = unit(group.axis);
    if (group.kind === "slide") poses.set(group.id, new Matrix4().makeTranslation(axis.multiplyScalar(by / 1000)));
    else {
      const origin = new Vector3(...group.origin).divideScalar(1000);
      poses.set(group.id, new Matrix4().makeTranslation(origin).multiply(new Matrix4().makeRotationAxis(axis, (by * Math.PI) / 180)).multiply(new Matrix4().makeTranslation(origin.clone().negate())));
    }
  }
  return poses;
}

/**
 * Where a slide or turn is at `t`, in mm or degrees from its start. The cycle starts with it where
 * the drawing shows it, so every step shows as a move, also in a draft that never brings it back.
 */
function placeAt(t: number, moves: Move[], times: Timing["times"], drawn: number): number {
  let at = drawn;
  for (const move of moves) {
    const { start, end } = times.get(move.id)!;
    if (t <= start) break;
    if (t >= end) {
      at = move.to;
      continue;
    }
    return at + (move.to - at) * along((t - start) / move.time, move.profile);
  }
  return at;
}

/**
 * How far, in mm along its belt, a carried group has ridden at `t` from where it is drawn. Each run
 * of the belt carries it to the station the run names, or else to the next station ahead of it, and
 * it starts and stops gently. Without a station ahead it stays where it is. The cycle starts with it
 * where the drawing shows it.
 */
function carriedAt(t: number, runs: Run[], times: Timing["times"], way: Vector3, centre: Vector3, stations: MotionFile["stations"]): number {
  const ahead = stations.map((station) => ({ name: station.name, by: new Vector3(...station.at).sub(centre).dot(way) })).sort((a, b) => a.by - b.by);
  let at = 0;
  for (const run of runs) {
    const { start, end } = times.get(run.id)!;
    if (t <= start) break;
    const to = run.to === undefined ? ahead.find((station) => station.by > at + 1) : ahead.find((station) => station.name === run.to);
    if (!to) continue;
    if (t >= end) {
      at = to.by;
      continue;
    }
    return at + (to.by - at) * along((t - start) / run.time, "smooth");
  }
  return at;
}
