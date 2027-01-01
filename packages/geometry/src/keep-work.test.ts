import { boxMiddle, LookFile, type ShotCamera, type TourShot, type UpdateAnswers } from "@kinemate/schema";
import { minus } from "@kinemate/schema/moves";
import type { Machine } from "@kinemate/workspace";
import { describe, expect, it, test } from "vitest";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import { boxOf } from "./part-fates.ts";
import type { Point } from "./part-tree.ts";
import { add, ARM, before, cell, face, film, GRIPPER, machine, motion, move, moved, paths, playsAsBefore, revised, screw, SLIDE, swung, update, type Updated } from "./test-cell.ts";
import { bar, block, listOf, type Placed, playing } from "./test-parts.ts";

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
  expect(updated.questions).toEqual([{ id: `joins:${GRIPPER}/Sensor:1`, things: ["arm"], asks: "joins", parts: [`${GRIPPER}/Sensor:1`, `${GRIPPER}/Screw M8:1`], suggested: "arm" }]);
  expect(updated.group("arm").parts).toEqual([ARM]);
  expect(updated.changes).toEqual([]);
  const at = (one: Updated, t: number) => playing(one.motion, one.after)(`${GRIPPER}/Sensor:1`, t);
  expect(at(updated, 4)).not.toEqual(at(updated, 0));

  const [id] = updated.ids as [string];
  const still = update([...cell, ...inside], { answers: { [id]: null } });
  expect(at(still, 4)).toEqual([1330, 500, 580]);
  playsAsBefore(still, paths);
  const jawed = update([...cell, ...inside], { answers: { [id]: "jaw1" } });
  expect(jawed.group("jaw1").parts).toEqual([`${GRIPPER}/Jaw:1`, `${GRIPPER}/Sensor:1`, `${GRIPPER}/Screw M8:1`]);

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

test("a shot follows the step of its own tour's cycle", () => {
  const pose: ShotCamera["start"] = { position: [0, -2000, 1000], target: [0, 0, 300] };
  const shot: TourShot = { id: "s", title: "S", step: "s1", from: [0, -1, 0], move: "hold", seconds: 4, camera: { start: pose, end: pose } };
  const step = (group: string, to: number) => ({ id: "s1", do: "move" as const, group, to, profile: "smooth" as const, start: { first: true as const }, time: 1, by: "you" as const });
  const { format: _, steps: _steps, ...shared } = motion;
  // Both cycles have a step "s1": the pusher moves in the one, and the arm in the other.
  const work: Machine = {
    ...machine,
    motion: { format: 2, ...shared, cycles: [{ id: "c1", steps: [step("pusher", 10)] }, { id: "c2", steps: [step("arm", 10)] }] },
    look: { format: 2, tours: [{ id: "showcase", shots: [shot] }, { id: "c2", cycle: "c2", shots: [shot] }] },
  };
  const { look } = update(revised(moved([0, 0, 100], "Cell/Pusher")), { work }).machine;
  const up = { position: [0, -2000, 1100], target: [0, 0, 400] };
  expect(look.tours).toEqual([{ id: "showcase", shots: [{ ...shot, camera: { start: up, end: up } }] }, { id: "c2", cycle: "c2", shots: [shot] }]);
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
    { kind: "reshaped", old: ["Cell/Cabinet (SUB):1/Module 2:1"], new: ["Cell/Cabinet (SUB):1/Module 2:1"], parts: 1, grew: [0, 120, 0] },
    { kind: "moved", old: ["Cell/Cabinet (SUB):1", "Cell/Fence (SUB):1/Post:1"], new: ["Cell/Cabinet (SUB):1", "Cell/Fence (SUB):1/Post:1"], parts: 5, by: [300, 0, 0], pair: ["Cell/Cabinet (SUB):1", "Cell/Cabinet (SUB):1"] },
  ]);
  expect(updated.counts).toEqual({ same: cell.length - 9, moved: 5, reshaped: 1, added: 1, removed: 3 });
});

describe("equal parts that moved together", () => {
  type Copy = { path: string; at: Point };
  const drawn = (copies: Copy[]) => listOf([...cell, ...copies.map((copy) => ({ ...copy, shape: screw }))]);
  /** The lines of several parts that moved, each with how far apart its pair lies in the two files. */
  const linesOf = (was: Copy[], is: Copy[]) => {
    const [before, after] = [drawn(was), drawn(is)];
    const { changes } = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { ...machine, motion: null });
    const middle = (list: typeof before, name: string) => boxMiddle(boxOf(list.parts.filter(({ path }) => path === name || path.startsWith(`${name}/`))));
    return changes.filter(({ kind, old }) => kind === "moved" && old.length > 1).map((line) => ({ ...line, apart: line.pair && minus(middle(after, line.pair[1]), middle(before, line.pair[0])) }));
  };
  const screws = (ats: Point[], numbers = ats.map((_, at) => at + 1)): Copy[] => ats.map((at, index) => ({ path: `Cell/Guide (SUB):1/Screw M8:${numbers[index]}`, at }));
  /** What stays of the guide, more than moves, so it never stands for its screws. */
  const rest = [0, 1, 2, 3, 4, 5, 6].map((at): Copy => ({ path: `Cell/Guide (SUB):1/Pin ${at}:1`, at: [2000, at * 100, 100] }));
  const gone = (ats: Point[], by: Point) => ats.map((at) => add(at, by));

  it("are paired with the one that stands where each went, not by their numbers", () => {
    const ats: Point[] = [[2000, 172, 1000], [2000, 128, 1000]];
    const lines = linesOf([...rest, ...screws(ats, [5, 6])], [...rest, ...screws(gone(ats, [0, 0, -22]), [7, 3])]);
    expect(lines).toMatchObject([{ parts: 2, by: [0, 0, -22], pair: ["Cell/Guide (SUB):1/Screw M8:5", "Cell/Guide (SUB):1/Screw M8:7"], apart: [0, 0, -22] }]);
  });

  it("are paired so whatever numbers they have now, and whichever way they went", () => {
    const ats = [0, 1, 2, 3, 4].map((at): Point => [2000 + at * 50, 0, 1000]);
    const orders = [[6, 7, 8, 9, 10], [10, 9, 8, 7, 6], [8, 6, 10, 7, 9], [9, 12, 10, 8, 11]];
    const ways: Point[] = [[0, 0, -22], [0, -40, 0], [0, 300, 0]];
    for (const by of ways)
      for (const order of orders) {
        const lines = linesOf([...rest, ...screws(ats)], [...rest, ...screws(gone(ats, by), order)]);
        expect({ order, lines }).toMatchObject({ order, lines: [{ parts: 5, by, apart: by }] });
      }
  });

  it("are paired by another one of them when an equal part that is no part of the line stands where the first went", () => {
    const row = [0, 1, 2, 3].map((at): Point => [2000 + at * 100, 0, 1000]);
    // The fifth stood where the first went, so nobody can tell which of the two is there now.
    const all: Point[] = [...row, [2000, 50, 1000]];
    const [line] = linesOf([...rest, ...screws(all)], [...rest, ...screws(gone(all, [0, 50, 0]), [6, 4, 3, 7, 5])]);
    expect(line).toMatchObject({ old: screws(row).map(({ path }) => path), by: [0, 50, 0], pair: ["Cell/Guide (SUB):1/Screw M8:2", "Cell/Guide (SUB):1/Screw M8:4"], apart: [0, 50, 0] });
  });

  it("are paired as whole units when they are units", () => {
    const unit = (at: Point, number: number): Copy[] => [{ path: `Cell/Stop (SUB):${number}/Pin:1`, at }, { path: `Cell/Stop (SUB):${number}/Pin:2`, at: add(at, [0, 70, 30]) }];
    const [left, right]: Point[] = [[2000, 0, 1000], [2300, 0, 1000]];
    const lines = linesOf([...unit(left!, 1), ...unit(right!, 2)], [...unit(add(left!, [0, 0, 40]), 8), ...unit(add(right!, [0, 0, 40]), 7)]);
    expect(lines).toMatchObject([{ parts: 4, by: [0, 0, 40], pair: ["Cell/Stop (SUB):1", "Cell/Stop (SUB):8"], apart: [0, 0, 40] }]);
  });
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
