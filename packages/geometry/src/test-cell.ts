import { LookFile, mainCycle, MotionFile, type MotionStep, type UpdateAnswers } from "@kinemate/schema";
import type { Machine } from "@kinemate/workspace";
import { expect } from "vitest";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { bar, block, listOf, type Placed, playing } from "./test-parts.ts";

// A small machine made by hand: a pusher, a robot arm with a gripper on it, a belt with a carton, and a
// cabinet and a fence that stand still. Then a designer changes it.
export const screw = bar(12, 4, { name: "Screw M8", fastener: "sure" });
export const [rod, face] = [bar(100, 6, { name: "Rod 12-50" }), block([10, 80, 80], { name: "Face 80", lean: [0, 5, 9] })];
export const jaw = block([20, 10, 60], { name: "Jaw", lean: [2, 1, 4] });
const post = block([40, 40, 900], { name: "Post" });
export const cell: Placed[] = [
  { path: "Cell/Base Plate:1", shape: block([4000, 3000, 20]), at: [0, 0, -10] },
  { path: "Cell/Pusher (SUB):1/Bracket:1", shape: block([40, 80, 270]), at: [0, 0, 135] },
  { path: "Cell/Pusher (SUB):1/Cylinder 50 Body:1", shape: block([100, 60, 60], { name: "Cylinder 50 Body" }), at: [0, 0, 300] },
  { path: "Cell/Pusher (SUB):1/Slide (SUB):1/Rod 12-50:1", shape: rod, at: [100, 0, 300] },
  { path: "Cell/Pusher (SUB):1/Slide (SUB):1/Face 80:1", shape: face, at: [155, 0, 300] },
  { path: "Cell/Pusher (SUB):1/Slide (SUB):1/Screw M8:1", shape: screw, at: [165, 0, 300] },
  { path: "Cell/Robot (SUB):1/Column:1", shape: block([100, 100, 600]), at: [1000, 500, 300] },
  { path: "Cell/Robot (SUB):1/Arm (SUB):1/Beam 400:1", shape: block([400, 40, 40], { name: "Beam 400", lean: [20, 3, 2] }), at: [1160, 500, 620] },
  { path: "Cell/Robot (SUB):1/Arm (SUB):1/Gripper (SUB):1/Plate:1", shape: block([60, 90, 10], { lean: [2, 1, 0] }), at: [1330, 500, 595] },
  { path: "Cell/Robot (SUB):1/Arm (SUB):1/Gripper (SUB):1/Jaw:1", shape: jaw, at: [1330, 470, 560] },
  { path: "Cell/Robot (SUB):1/Arm (SUB):1/Gripper (SUB):1/Jaw:2", shape: jaw, at: [1330, 530, 560], turn: 180 },
  { path: "Cell/Conveyor (SUB):1/Belt:1", shape: block([800, 300, 10]), at: [-800, 500, 795] },
  { path: "Cell/Conveyor (SUB):1/Frame:1", shape: block([800, 320, 100]), at: [-800, 500, 740] },
  { path: "Cell/Carton:1", shape: block([200, 200, 200]), at: [-1000, 500, 900] },
  ...[0, 1, 2, 3, 4].map((at): Placed => ({ path: `Cell/Cabinet (SUB):1/Module ${at}:1`, shape: block([50, 60 + at * 10, 90]), at: [-500 + at * 200, -1000, 400] })),
  { path: "Cell/Fence (SUB):1/Post:1", shape: post, at: [-1500, -1300, 450] },
  { path: "Cell/Fence (SUB):1/Post:2", shape: post, at: [1500, -1300, 450] },
  { path: "Cell/Fence (SUB):1/Post:3", shape: post, at: [1500, 1300, 450] },
  { path: "Cell/Fence (SUB):1/Lamp (SUB):1/Red:1", shape: block([50, 50, 60]), at: [1500, -1300, 1000] },
  { path: "Cell/Fence (SUB):1/Lamp (SUB):1/Foot:1", shape: block([50, 50, 70]), at: [1500, -1300, 935] },
  { path: "Cell/Fence (SUB):1/Lamp Bracket:1", shape: block([30, 90, 10]), at: [1500, -1255, 900] },
];
export const SLIDE = "Cell/Pusher (SUB):1/Slide (SUB):1";
export const ARM = "Cell/Robot (SUB):1/Arm (SUB):1";
export const GRIPPER = `${ARM}/Gripper (SUB):1`;

export const known = { evidence: "Drawn so.", sure: "high" } as const;
export const move = (id: string, group: string, to: number, start: MotionStep["start"], more = {}): MotionStep => ({ id, do: "move", group, to, start, time: 1, by: "you", profile: "even", ...more });
const approved = { approved: { by: "Engineer A", at: "2026-01-01T00:00:00.000Z" } };
export const motion = MotionFile.parse({
  format: 1,
  belts: [{ ...known, id: "belt", name: "Infeed belt", parts: ["Cell/Conveyor (SUB):1"], direction: [1, 0, 0], surface: 800, speed: 200 }],
  groups: [
    { ...known, id: "pusher", name: "Pusher", kind: "slide", parts: [SLIDE], axis: [1, 0, 0], travel: 50, modelledAt: 0 },
    { ...known, id: "arm", name: "Arm", kind: "turn", parts: [ARM], axis: [0, 0, 1], origin: [1000, 500, 600], travel: 180, modelledAt: 0 },
    { ...known, id: "jaw1", name: "Jaw 1", kind: "slide", parts: [`${GRIPPER}/Jaw:1`], axis: [0, 1, 0], travel: 10, modelledAt: 0, on: "arm" },
    { ...known, id: "jaw2", name: "Jaw 2", kind: "slide", parts: [`${GRIPPER}/Jaw:2`], axis: [0, -1, 0], travel: 10, modelledAt: 0, on: "arm" },
    { ...known, id: "carton", name: "Carton", kind: "carried", parts: ["Cell/Carton:1"], on: "belt" },
  ],
  stations: [{ name: "Pick", at: [-600, 500, 900] }],
  steps: [
    { id: "feed", do: "run", belt: "belt", to: "Pick", start: { first: true }, time: 2, by: "you" },
    move("out", "pusher", 50, { after: "feed" }, approved),
    move("back", "pusher", 0, { after: "out" }),
    move("swing", "arm", 120, { with: "back" }, { seeThrough: { parts: ["Cell/Fence (SUB):1/Lamp (SUB):1", "Cell/Fence (SUB):1/Post:2"], why: "It hides the arm.", accepted: true } }),
    move("grip1", "jaw1", 10, { after: "swing" }),
    move("grip2", "jaw2", 10, { after: "swing" }),
    move("home", "arm", 0, { after: "grip1" }),
  ],
});
export const machine: Machine = { motion, look: { format: 1 }, placement: { format: 1, up: "z", floor: -20 } };

/** What became of a part of the cell: another place, turn, shape or path, or null for gone. */
export type Change = Partial<Placed> | null;
/** The cell after `change` had each part. */
export const revised = (change: (part: Placed) => Change | undefined, added: Placed[] = []) => [...cell.flatMap((part) => { const made = change(part); return made === null ? [] : [{ ...part, ...made }]; }), ...added];
export const add = ([x, y, z]: Point, [a, b, c]: Point): Point => [x + a, y + b, z + c];
/** Every part under one of `paths` goes `by`. */
export const moved = (by: Point, ...paths: string[]) => (part: Placed) => (paths.some((path) => part.path.startsWith(path)) ? { at: add(part.at, by) } : undefined);
/** Every part under `path` turns by so many degrees about the arm's pivot. */
export const swung = (turn: number, path: string) => (part: Placed) => {
  if (!part.path.startsWith(path)) return undefined;
  const [cos, sin, x, y] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180), part.at[0] - 1000, part.at[1] - 500];
  return { at: [1000 + cos * x - sin * y, 500 + sin * x + cos * y, part.at[2]] as Point, turn: (part.turn ?? 0) + turn };
};

export const before = listOf(cell);
export function update(parts: Placed[], { answers, work = machine }: { answers?: UpdateAnswers; work?: Machine } = {}) {
  const after = listOf(parts);
  const kept = keepWork({ match: matchParts(before, after), before, after, up: "z" }, work, answers);
  const now = MotionFile.parse(mainCycle(kept.machine.motion));
  LookFile.parse(kept.machine.look);
  return { ...kept, motion: now, group: (id: string) => now.groups.find((group) => group.id === id)!, ids: kept.questions.map(({ id }) => id), after };
}
export type Updated = ReturnType<typeof update>;
/** Where `paths` go through the cycle, every quarter second, to a hundredth of a mm. */
export const film = (path: string, played: ReturnType<typeof playing>) => Array.from({ length: 29 }, (_, at) => played(path, at / 4).map((value) => Math.round(value * 100) / 100 + 0));
/** Each part at `paths` goes where it went before, or everywhere `by` further. */
export const playsAsBefore = (updated: Updated, paths: string[], by: Point = [0, 0, 0]) => {
  const [was, is] = [playing(motion, before), playing(updated.motion, updated.after)];
  for (const path of paths) expect([path, film(path, is)]).toEqual([path, film(path, was).map((place) => add(place as Point, by).map((value) => Math.round(value * 100) / 100 + 0))]);
};
export const paths = cell.map(({ path }) => path);
