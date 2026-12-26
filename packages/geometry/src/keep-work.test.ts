import { LookFile, MotionFile, type MotionStep, type UpdateAnswers } from "@kinemate/schema";
import type { Machine } from "@kinemate/workspace";
import { expect, test } from "vitest";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { bar, block, listOf, type Placed, playing } from "./test-parts.ts";

// A small machine made by hand: a pusher, a robot arm with a gripper on it, a belt with a carton, and a
// cabinet and a fence that stand still. Then a designer changes it.
const screw = bar(12, 4, { name: "Screw M8", fastener: "sure" });
const [rod, face] = [bar(100, 6, { name: "Rod 12-50" }), block([10, 80, 80], { name: "Face 80", lean: [0, 5, 9] })];
const jaw = block([20, 10, 60], { name: "Jaw", lean: [2, 1, 4] });
const post = block([40, 40, 900], { name: "Post" });
const cell: Placed[] = [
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
const SLIDE = "Cell/Pusher (SUB):1/Slide (SUB):1";
const ARM = "Cell/Robot (SUB):1/Arm (SUB):1";
const GRIPPER = `${ARM}/Gripper (SUB):1`;

const known = { evidence: "Drawn so.", sure: "high" } as const;
const move = (id: string, group: string, to: number, start: MotionStep["start"], more = {}): MotionStep => ({ id, do: "move", group, to, start, time: 1, by: "you", profile: "even", ...more });
const approved = { approved: { by: "Engineer A", at: "2026-01-01T00:00:00.000Z" } };
const motion = MotionFile.parse({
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
const machine: Machine = { motion, look: { format: 1 }, placement: { format: 1, up: "z", floor: -20 } };

/** What became of a part of the cell: another place, turn, shape or path, or null for gone. */
type Change = Partial<Placed> | null;
/** The cell after `change` had each part. */
const revised = (change: (part: Placed) => Change | undefined, added: Placed[] = []) => [...cell.flatMap((part) => { const made = change(part); return made === null ? [] : [{ ...part, ...made }]; }), ...added];
const add = ([x, y, z]: Point, [a, b, c]: Point): Point => [x + a, y + b, z + c];
/** Every part under one of `paths` goes `by`. */
const moved = (by: Point, ...paths: string[]) => (part: Placed) => (paths.some((path) => part.path.startsWith(path)) ? { at: add(part.at, by) } : undefined);
/** Every part under `path` turns by so many degrees about the arm's pivot. */
const swung = (turn: number, path: string) => (part: Placed) => {
  if (!part.path.startsWith(path)) return undefined;
  const [cos, sin, x, y] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180), part.at[0] - 1000, part.at[1] - 500];
  return { at: [1000 + cos * x - sin * y, 500 + sin * x + cos * y, part.at[2]] as Point, turn: (part.turn ?? 0) + turn };
};

const before = listOf(cell);
function update(parts: Placed[], { answers, work = machine }: { answers?: UpdateAnswers; work?: Machine } = {}) {
  const after = listOf(parts);
  const kept = keepWork({ match: matchParts(before, after), before, after, up: "z" }, work, answers);
  const now = MotionFile.parse(kept.machine.motion);
  LookFile.parse(kept.machine.look);
  return { ...kept, motion: now, group: (id: string) => now.groups.find((group) => group.id === id)!, ids: kept.questions.map(({ id }) => id), after };
}
type Updated = ReturnType<typeof update>;
/** Where `paths` go through the cycle, every quarter second, to a hundredth of a mm. */
const film = (path: string, played: ReturnType<typeof playing>) => Array.from({ length: 29 }, (_, at) => played(path, at / 4).map((value) => Math.round(value * 100) / 100 + 0));
/** Each part at `paths` goes where it went before, or everywhere `by` further. */
const playsAsBefore = (updated: Updated, paths: string[], by: Point = [0, 0, 0]) => {
  const [was, is] = [playing(motion, before), playing(updated.motion, updated.after)];
  for (const path of paths) expect([path, film(path, is)]).toEqual([path, film(path, was).map((place) => add(place as Point, by).map((value) => Math.round(value * 100) / 100 + 0))]);
};
const paths = cell.map(({ path }) => path);

test("the same drawing again changes nothing", () => {
  const updated = update(cell);
  expect(updated.machine).toEqual(machine);
  expect(updated).toMatchObject({ questions: [], changes: [], counts: { same: cell.length, moved: 0, reshaped: 0, added: 0, removed: 0 } });
});

test("the whole machine drawn elsewhere takes its work along", () => {
  const work: Machine = { ...machine, look: { format: 1, views: [{ id: "v1", name: "Front", position: [1, -5, 2], target: [1, 0, 0.5], cut: { normal: [0, 0, 1], at: 0.5 } }] } };
  const updated = update(revised(moved([100, -200, 50], "Cell")), { work });
  playsAsBefore(updated, paths, [100, -200, 50]);
  expect(updated.ids).toEqual([]);
  expect(updated.motion).toMatchObject({ belts: [{ surface: 850 }], stations: [{ at: [-500, 300, 950] }] });
  expect(updated.group("arm")).toMatchObject({ origin: [1100, 300, 650], modelledAt: 0 });
  expect(updated.machine.placement).toEqual({ format: 1, up: "z", floor: 30 });
  expect(updated.machine.look.views).toEqual([{ id: "v1", name: "Front", position: [1.1, -5.2, 2.05], target: [1.1, -0.2, 0.55], cut: { normal: [0, 0, 1], at: 0.55 } }]);
  expect(updated.changes).toEqual([{ kind: "moved", old: ["Cell"], new: ["Cell"], parts: cell.length, by: [100, -200, 50] }]);
});

test("a unit that moved with its frame takes its motion along, also when it went the way it travels", () => {
  const pusher = update(revised(moved([30, 0, 20], "Cell/Pusher (SUB):1")));
  expect(pusher.ids).toEqual([]);
  playsAsBefore(pusher, paths.filter((path) => path.startsWith("Cell/Pusher")), [30, 0, 20]);
  playsAsBefore(pusher, paths.filter((path) => !path.startsWith("Cell/Pusher")));
  expect(pusher.changes).toEqual([{ kind: "moved", old: ["Cell/Pusher (SUB):1"], new: ["Cell/Pusher (SUB):1"], parts: 5, by: [30, 0, 20] }]);

  const robot = update(revised(moved([0, 0, 40], "Cell/Robot (SUB):1")));
  playsAsBefore(robot, paths.filter((path) => path.startsWith("Cell/Robot")), [0, 0, 40]);
  // The belt, its station and its carton are one place.
  const infeed = update(revised(moved([0, 60, 15], "Cell/Conveyor", "Cell/Carton")));
  playsAsBefore(infeed, ["Cell/Carton:1"], [0, 60, 15]);
  expect(infeed.motion).toMatchObject({ belts: [{ surface: 815 }], stations: [{ at: [-600, 560, 915] }] });
});

test("a list that names a sub-assembly names it by its new name, and one for a part that is gone loses it", () => {
  const renamed = update(revised(({ path }) => (path.endsWith("Screw M8:1") ? null : path.startsWith("Cell/Pusher") ? { path: path.replace("Pusher (SUB):1", "Side Pusher Rev B (SUB):1") } : undefined)));
  expect(renamed.ids).toEqual([]);
  expect(renamed.group("pusher").parts).toEqual(["Cell/Side Pusher Rev B (SUB):1/Slide (SUB):1"]);
  expect(renamed.changes.map(({ kind, new: now, parts }) => [kind, now, parts])).toEqual([["removed", [], 1], ["renamed", ["Cell/Side Pusher Rev B (SUB):1"], 4]]);
  const noLamp = update(revised(({ path }) => (path.includes("Lamp") ? null : undefined)));
  expect(noLamp.motion.steps.find(({ id }) => id === "swing")?.seeThrough?.parts).toEqual(["Cell/Fence (SUB):1/Post:2"]);
});

test("a part in another sub-assembly still goes with what moved it, and with nothing else", () => {
  const updated = update(revised(({ path }) => (path.endsWith("Face 80:1") ? { path: `${ARM}/Face 80:1` } : path.endsWith("Jaw:1") ? { path: `${ARM}/Jaw:1` } : undefined)));
  expect(updated.ids).toEqual([]);
  expect(updated.group("jaw1").parts).toEqual([`${ARM}/Jaw:1`]);
  // The arm's own list may not name what holds the pusher's face now. A jaw goes with it anyway.
  expect(updated.group("arm").parts).toEqual([`${ARM}/Beam 400:1`, GRIPPER, `${ARM}/Jaw:1`]);
  const [was, is] = [playing(motion, before), playing(updated.motion, updated.after)];
  expect(film(`${ARM}/Face 80:1`, is)).toEqual(film(`${SLIDE}/Face 80:1`, was));
  expect(film(`${ARM}/Jaw:1`, is)).toEqual(film(`${GRIPPER}/Jaw:1`, was));
});

test("a slide drawn further along its travel keeps its motion, and that is a question", () => {
  const drawn = revised(moved([30, 0, 0], SLIDE));
  const updated = update(drawn);
  const question = { id: "place:pusher", things: ["pusher"], asks: "place", places: [{ thing: "pusher", travel: 50, from: 0, to: 30 }], suggested: "same" };
  expect(updated.questions).toEqual([question]);
  expect(updated.motion.toCheck).toEqual([question]);
  expect(updated.group("pusher")).toMatchObject({ modelledAt: 30, startsAt: 0, travel: 50 });
  playsAsBefore(updated, paths);
  expect(updated.changes).toEqual([]);

  const along = update(drawn, { answers: { "place:pusher": "moved" } });
  expect(along.motion.toCheck).toBeUndefined();
  expect(along.questions).toEqual([question]);
  playsAsBefore(along, [`${SLIDE}/Face 80:1`], [30, 0, 0]);
  // Drawn where it can't go, only the motion can have moved.
  const outside = update(revised(moved([-20, 0, 0], SLIDE)), { answers: { "place:pusher": "same" } });
  expect(outside.questions).toMatchObject([{ places: [{ from: 0, to: -20 }], suggested: "moved" }]);
  expect(outside.motion.toCheck).toHaveLength(1);
  playsAsBefore(outside, [`${SLIDE}/Face 80:1`], [-20, 0, 0]);
});

test("a turn drawn at another angle keeps its motion, and what is on it needs no question of its own", () => {
  const updated = update(revised(swung(90, ARM)));
  expect(updated.questions).toMatchObject([{ id: "place:arm", places: [{ from: 0, to: 90 }], suggested: "same" }]);
  playsAsBefore(updated, paths);
  expect(updated.group("jaw1")).toMatchObject({ axis: [-1, 0, 0], modelledAt: 0 });
  // Both jaws drawn closed are one question.
  const jaws = update(revised((part) => moved([0, 10, 0], `${GRIPPER}/Jaw:1`)(part) ?? moved([0, -10, 0], `${GRIPPER}/Jaw:2`)(part)));
  expect(jaws.questions).toMatchObject([{ things: ["jaw1", "jaw2"], places: [{ thing: "jaw1", to: 10 }, { thing: "jaw2", to: 10 }], suggested: "same" }]);
  playsAsBefore(jaws, paths);
});

test("a new size of a moving part, or of the cylinder beside it, asks how far it travels", () => {
  const longer = bar(150, 6, { name: "Rod 12-100" });
  const body = block([150, 60, 60], { name: "Cylinder 100 Body" });
  const bigger = revised(({ path, at }) =>
    path.endsWith("Rod 12-50:1") ? { path: path.replace("12-50", "12-100"), shape: longer, at: add(at, [-25, 0, 0]) } : path.endsWith("Body:1") ? { path: path.replace("50", "100"), shape: body, at: add(at, [-25, 0, 0]) } : undefined,
  );
  const updated = update(bigger);
  expect(updated.questions).toMatchObject([{ id: "travel:pusher", asks: "travel", travel: 50, named: 100, suggested: 50, parts: [{ was: [100, 12, 12], is: [150, 12, 12] }, { new: "Cell/Pusher (SUB):1/Cylinder 100 Body:1", was: [100, 60, 60], is: [150, 60, 60] }] }]);
  expect(updated.motion.steps).toEqual(motion.steps);

  const far = update(bigger, { answers: { "travel:pusher": 100 } });
  expect(far.motion.toCheck).toBeUndefined();
  expect(far.group("pusher")).toMatchObject({ travel: 100, modelledAt: 0 });
  // The step that went to its end does so still, which its approval didn't see.
  expect(far.motion.steps.filter((step) => step.do === "move" && step.group === "pusher")).toEqual([move("out", "pusher", 100, { after: "feed" }), motion.steps[2]]);
  const short = update(bigger, { answers: { "travel:pusher": 20 } });
  expect(short.motion.steps.flatMap((step) => (step.do === "move" && step.group === "pusher" ? [step.to] : []))).toEqual([20, 0]);

  const nothing = (shape: Placed["shape"], end: string) => update(revised(({ path }) => (path.endsWith(end) ? { shape } : undefined))).ids;
  expect(nothing({ ...face, volume: face.volume * 0.998 }, "Face 80:1")).toEqual([]);
  expect(nothing(bar(16, 4, { name: "Screw M8", fastener: "sure" }), "Screw M8:1")).toEqual([]);
  expect(nothing(block([50, 70, 95]), "Module 1:1")).toEqual([]);
});

test("a new part in or on something that moves is asked about, and moves along until someone says it doesn't", () => {
  const sensor = block([20, 20, 20], { name: "Sensor" });
  const inside: Placed[] = [{ path: `${GRIPPER}/Sensor:1`, shape: sensor, at: [1330, 500, 580] }, { path: `${GRIPPER}/Screw M8:1`, shape: screw, at: [1330, 500, 590] }];
  const updated = update([...cell, ...inside]);
  expect(updated.questions).toEqual([{ id: `joins:${GRIPPER}/Screw M8:1`, things: ["arm"], asks: "joins", parts: [`${GRIPPER}/Screw M8:1`, `${GRIPPER}/Sensor:1`], suggested: "arm" }]);
  expect(updated.group("arm").parts).toEqual([ARM]);
  expect(updated.changes).toEqual([]);
  const at = (one: Updated, t: number) => playing(one.motion, one.after)(`${GRIPPER}/Sensor:1`, t);
  expect(at(updated, 4)).not.toEqual(at(updated, 0));

  const [id] = updated.ids as [string];
  const still = update([...cell, ...inside], { answers: { [id]: null } });
  expect(at(still, 4)).toEqual([1330, 500, 580]);
  playsAsBefore(still, paths);
  const jawed = update([...cell, ...inside], { answers: { [id]: "jaw1" } });
  expect(jawed.group("jaw1").parts).toEqual([`${GRIPPER}/Jaw:1`, `${GRIPPER}/Screw M8:1`, `${GRIPPER}/Sensor:1`]);

  const loose = (place: Point) => update([...cell, { path: "Cell/Sensor:1", shape: sensor, at: place }]).ids;
  expect(loose([1100, 530, 620])).toEqual(["joins:Cell/Sensor:1"]);
  // On the fence, or between the arm and its column: nothing says it moves.
  expect(loose([1500, 1300, 910])).toEqual([]);
  expect(loose([1000, 500, 610])).toEqual([]);
});

test("what loses all its parts stays, with its steps, until someone says what it is now", () => {
  const other: Placed[] = [{ path: "Cell/Lift (SUB):1/Table:1", shape: block([700, 700, 30]), at: [0, 1200, 100] }];
  const swapped = revised(({ path }) => (path.startsWith(SLIDE) ? null : undefined), other);
  const updated = update(swapped);
  expect(updated.questions).toEqual([{ id: "which:pusher", things: ["pusher"], asks: "which", old: [SLIDE], new: [], suggested: [null] }]);
  expect(updated.motion).toEqual({ ...motion, toCheck: updated.questions });
  const named = update(swapped, { answers: { "which:pusher": ["Cell/Lift (SUB):1"] } });
  expect(named.group("pusher").parts).toEqual(["Cell/Lift (SUB):1"]);
  expect(named.motion.toCheck).toBeUndefined();
  expect(update(swapped, { answers: { "which:pusher": ["Cell/Nowhere:1"] } }).motion.toCheck).toHaveLength(1);
});

test("parts that nobody can tell apart are asked about only when it matters", () => {
  const match = { ...matchParts(before, before), unsure: [{ old: [`${GRIPPER}/Jaw:1`, `${GRIPPER}/Jaw:2`], new: [`${GRIPPER}/Jaw:1`, `${GRIPPER}/Jaw:2`] }, { old: ["Cell/Fence (SUB):1/Post:1", "Cell/Fence (SUB):1/Post:2"], new: ["Cell/Fence (SUB):1/Post:2"] }] };
  const kept = (answers?: UpdateAnswers) => keepWork({ match, before, after: before, up: "z" }, machine, answers);
  const { questions, machine: same } = kept();
  expect(questions).toMatchObject([{ asks: "which", things: ["jaw1", "jaw2"], old: match.unsure[0]!.old, new: match.unsure[0]!.new, suggested: match.unsure[0]!.new }]);
  expect(same.motion!.groups).toEqual(motion.groups);
  const other = kept({ [questions[0]!.id]: [`${GRIPPER}/Jaw:2`, `${GRIPPER}/Jaw:1`] }).machine.motion!;
  expect(other.groups.filter(({ id }) => id.startsWith("jaw")).map(({ parts }) => parts)).toEqual([[`${GRIPPER}/Jaw:2`], [`${GRIPPER}/Jaw:1`]]);
});

test("the look follows its parts, and each camera follows what it shows", () => {
  const pose = { position: [0, -2000, 1000], target: [0, 0, 300] } as const;
  const shot = { from: [0, -1, 0], move: "hold", seconds: 4 } as const;
  const LAMP = "Cell/Fence (SUB):1/Lamp (SUB):1";
  const look = LookFile.parse({
    format: 1,
    materials: { byPart: { "Cell/Fence (SUB):1/Post:2": { finish: "steel" }, [LAMP]: { finish: "glass" }, "Cell/Cabinet (SUB):1": { finish: "paint" } } },
    fasteners: { "Face 80": true },
    views: [
      { id: "cabinet", name: "Cabinet", position: [0, -3, 1], target: [0, -1, 0.4], parts: ["Cell/Cabinet (SUB):1", LAMP] },
      { id: "lamp", name: "Lamp", position: [0, -3, 1], target: [1.5, -1.3, 1], parts: [LAMP] },
    ],
    tours: [
      {
        id: "showcase",
        hides: [LAMP],
        shots: [
          { ...shot, id: "pusher", title: "Pusher", camera: { start: pose, end: pose, follow: "pusher" }, seeThrough: [LAMP], hides: [LAMP, "Cell/Fence (SUB):1/Post:1"] },
          { ...shot, id: "out", title: "Out", step: "out", camera: { start: pose, end: pose } },
          { ...shot, id: "robot", title: "Robot", step: "swing", camera: { start: pose, end: pose, follow: LAMP } },
          { ...shot, id: "walk", title: "Walk", camera: { points: [{ at: [0, -2000, 0], looks: LAMP }, { at: [500, -2000, 0], looks: "arm" }], eye: 1600 } },
        ],
      },
    ],
  });
  const gone = (part: Placed) => (part.path.includes("Lamp") || part.path.endsWith("Post:2") ? null : undefined);
  const parts = revised((part) => {
    if (part.path.endsWith("Face 80:1")) return { path: part.path.replace("80", "80 B"), shape: { ...part.shape, name: "Face 80 B" }, at: add(part.at, [0, 0, 100]) };
    return gone(part) === null ? null : (moved([0, 0, 100], "Cell/Pusher")(part) ?? moved([300, 0, 0], "Cell/Cabinet")(part));
  });
  const { look: now } = update(parts, { work: { ...machine, look } }).machine;
  expect(now.materials?.byPart).toEqual({ "Cell/Fence (SUB):1/Post:1": { finish: "steel" }, "Cell/Cabinet (SUB):1": { finish: "paint" } });
  expect(now.fasteners).toEqual({ "Face 80": true, "Face 80 B": true });
  // Without its lamp the cabinet's view shows the cabinet, but it stood for both. The lamp's camera stays where it was.
  expect(now.views).toEqual([{ ...look.views![0], parts: ["Cell/Cabinet (SUB):1"] }, { id: "lamp", name: "Lamp", position: [0, -3, 1], target: [1.5, -1.3, 1] }]);
  const up = { position: [0, -2000, 1100], target: [0, 0, 400] };
  expect(now.tours).toEqual([
    {
      id: "showcase",
      shots: [
        { ...shot, id: "pusher", title: "Pusher", camera: { start: up, end: up, follow: "pusher" }, hides: ["Cell/Fence (SUB):1/Post:1"] },
        { ...shot, id: "out", title: "Out", step: "out", camera: { start: up, end: up } },
        { ...shot, id: "robot", title: "Robot", step: "swing", camera: { start: pose, end: pose } },
        { ...shot, id: "walk", title: "Walk", camera: { points: [{ at: [0, -2000, 0] }, { at: [500, -2000, 0], looks: "arm" }], eye: 1600 } },
      ],
    },
  ]);
});

test("what an update before left to check is still to check, with the names of today", () => {
  const first = update([...cell, { path: `${GRIPPER}/Sensor:1`, shape: block([20, 20, 20]), at: [1330, 500, 580] }]);
  const [before, after] = [first.after, listOf(revised(({ path }) => ({ path: path.replace("Robot", "Robot B") }), [{ path: `${GRIPPER.replace("Robot", "Robot B")}/Sensor:1`, shape: block([20, 20, 20]), at: [1330, 500, 580] }]))];
  const again = keepWork({ match: matchParts(before, after), before, after, up: "z" }, first.machine);
  expect(again.questions).toEqual([]);
  expect(again.machine.motion!.toCheck).toMatchObject([{ asks: "joins", things: ["arm"], parts: [`${GRIPPER.replace("Robot", "Robot B")}/Sensor:1`] }]);
});

test("the list of other changes is short: what went the same way is one line, and what is gone together too", () => {
  const updated = update(
    revised((part) => (part.path.includes("Lamp") ? null : part.path.endsWith("Module 2:1") ? { shape: block([50, 200, 90]) } : moved([300, 0, 0], "Cell/Cabinet", "Cell/Fence (SUB):1/Post:1")(part)), [{ path: "Cell/Bin:1", shape: block([300, 300, 300]), at: [-1500, 1000, 150] }]),
  );
  expect(updated.ids).toEqual([]);
  expect(updated.changes).toEqual([
    { kind: "removed", old: ["Cell/Fence (SUB):1/Lamp (SUB):1", "Cell/Fence (SUB):1/Lamp Bracket:1"], new: [], parts: 3 },
    { kind: "added", old: [], new: ["Cell/Bin:1"], parts: 1 },
    { kind: "reshaped", old: ["Cell/Cabinet (SUB):1/Module 2:1"], new: ["Cell/Cabinet (SUB):1/Module 2:1"], parts: 1 },
    { kind: "moved", old: ["Cell/Cabinet (SUB):1", "Cell/Fence (SUB):1/Post:1"], new: ["Cell/Cabinet (SUB):1", "Cell/Fence (SUB):1/Post:1"], parts: 5, by: [300, 0, 0] },
  ]);
  expect(updated.counts).toEqual({ same: cell.length - 9, moved: 5, reshaped: 1, added: 1, removed: 3 });
});

test("parts that each went another way share one last line", () => {
  const loose = Array.from({ length: 30 }, (_, at): Placed => ({ path: `Cell/Tag ${at}:1`, shape: block([30 + at, 50, 5]), at: [at * 200, 5000, 0] }));
  const [before, after] = [listOf(loose), listOf(loose.map((part, at) => ({ ...part, at: add(part.at, [0, 5 + at * 3, 0]) })))];
  const { changes } = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { ...machine, motion: null });
  expect(changes).toHaveLength(21);
  expect(changes.map(({ parts, by }) => [parts, by !== undefined])).toEqual([[10, false], ...changes.slice(1).map(() => [1, true])]);
});

test("a module with no motion has its look carried over and no question", () => {
  const { machine: now, questions } = keepWork({ match: matchParts(before, before), before, after: before, up: "z" }, { ...machine, motion: null });
  expect([now.motion, questions]).toEqual([null, []]);
});
