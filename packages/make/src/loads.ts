import { boxMass, type Mass, type Move } from "./effort.ts";
import { followed, loopsOf } from "./linked.ts";
import { countedAs } from "./materials.ts";
import { back, direction, type Matrix, point, times, type Vec } from "./matrix.ts";
import { cycleOf, jointsAt, movesOf } from "./pose.ts";
import { profileOf } from "./profiles.ts";
import { type Block, boxOfBlock, type Part, type Resolved } from "./resolve.ts";
import { sectionOf } from "./steel.ts";

// What a machine weighs and where, and how its steps move that. Worked out from the blocks, before a part is built.

const volumeOf = (block: Block) => (block.tube ? sectionOf(block.tube).area * lengthOf(block) : block.shape === "box" ? [0, 1, 2].reduce((size, k) => size * (block.to[k]! - block.from[k]!), 1) : (Math.PI * (block.d ** 2 - block.bore ** 2) * block.length) / 4);

const lengthOf = (block: Block) => (block.shape === "round" ? block.length : Math.max(...block.tube!.axis.map((x, k) => Math.abs(x) * (block.to[k]! - block.from[k]!))));

/** An aluminium profile is mostly air: its real section counts. */
const profileKg = ({ stock }: Part) => {
  const made = stock?.item === "profile" ? profileOf(stock.sizes.entry) : null;
  return made && made.area * Number(stock!.sizes.length) * made.metal.density;
};

/** Every copy as points with their kg, where it stands at rest. Blocks that overlap count twice, so it is on the safe side. */
export function massesOf(machine: Resolved): (Mass & { copy: string })[] {
  return machine.parts.flatMap((part) => {
    const all = part.blocks.reduce((sum, block) => sum + volumeOf(block), 0);
    const kg = part.mass ?? profileKg(part) ?? all * countedAs(part);
    return part.copies.flatMap((copy) =>
      part.blocks.flatMap((block) => {
        const { from, to } = boxOfBlock(block);
        const half = [0, 1, 2].map((k) => direction(copy.place, [0, 1, 2].map((i) => (i === k ? (to[k]! - from[k]!) / 2 : 0)) as Vec));
        return boxMass((kg * volumeOf(block)) / all, point(copy.place, [0, 1, 2].map((k) => (from[k]! + to[k]!) / 2) as Vec), half).map((mass) => ({ ...mass, copy: copy.id }));
      }),
    );
  });
}

export type Weighed = ReturnType<typeof massesOf>;

/** Where every mass is at a moment, and where it goes when `driver` is moved on by a little. `joints` are all their values there. */
export function spotsAt(machine: Resolved, masses: Weighed, seconds: number): { now: Record<string, Matrix>; values: Record<string, number>; moved: (driver: string, by: number) => { spots: Vec[]; joints: Record<string, number> } } {
  const cycle = cycleOf(machine);
  const values = jointsAt(machine, seconds);
  const now = cycle.at(seconds);
  const was = movesOf(machine.joints, values);
  return {
    ...{ now, values },
    moved: (driver, by) => {
      const next = followed(machine.joints, { ...values, [driver]: values[driver]! + by });
      const moved = movesOf(machine.joints, next);
      const goes = new Map(machine.joints.map(({ id }) => [id, times(moved.get(id)!, back(was.get(id)!))]));
      const spots = masses.map(({ copy, at }) => {
        const there = now[copy] ? point(now[copy], at) : at;
        const joint = cycle.carrier(copy, seconds);
        return joint ? point(goes.get(joint)!, there) : there;
      });
      return { spots, joints: next };
    },
  };
}

/** Every step that moves joint `own`, or what drives it in a loop. `long` tells how long its cylinder is, from the joint's own value. */
export function movesFor(machine: Resolved, masses: Weighed, own: string, long: (value: number) => number): Move[] {
  const driver = loopsOf(machine.joints).loops.find(({ loop }) => loop.followers.includes(own))?.loop.driver ?? own;
  return machine.steps.flatMap((step): Move[] => {
    const way = step.joint === driver ? step.to - jointsAt(machine, step.start)[driver]! : 0;
    if (way === 0) return [];
    return [
      {
        ...{ way, time: step.time },
        at: (share) => {
          const { moved } = spotsAt(machine, masses, step.start + step.time * share);
          return (by) => {
            const { spots, joints } = moved(driver, by);
            return { spots, long: long(joints[own]!) };
          };
        },
      },
    ];
  });
}

/** The joint a part's first copy goes with, when it is of this kind. */
export const ownJoint = (machine: Resolved, part: Part, kind: "slide" | "turn") => machine.joints.find((joint) => joint.kind === kind && joint.id === cycleOf(machine).carrier(part.copies[0]!.id, 0));
