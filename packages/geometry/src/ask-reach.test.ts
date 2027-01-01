import { cycleOf, cyclesOf, mainCycle, MotionFile, type SavedMotion, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { expect, test } from "vitest";
import { threeCycles } from "../../workspace/test/three-cycles.ts";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { add, known, move } from "./test-cell.ts";
import { block, listOf, type Placed, playing } from "./test-parts.ts";

// A gantry with two slides takes a cap from a nest and puts it on a fixture, and an arm takes a second one
// from a tray to a turntable. Then the designer moves one of the places.
const parts: Placed[] = [
  { path: "Line/Base:1", shape: block([3000, 2000, 20]), at: [0, 0, -10] },
  { path: "Line/Gantry (SUB):1/Beam:1", shape: block([900, 60, 60]), at: [300, 0, 800] },
  { path: "Line/Gantry (SUB):1/Carriage (SUB):1/Plate:1", shape: block([80, 20, 120]), at: [0, 40, 800] },
  { path: "Line/Gantry (SUB):1/Carriage (SUB):1/Motor:1", shape: block([60, 70, 50]), at: [0, 80, 850] },
  { path: "Line/Gantry (SUB):1/Carriage (SUB):1/Gripper:1", shape: block([40, 50, 200], { name: "Gripper" }), at: [0, 60, 600] },
  { path: "Line/Nest:1", shape: block([120, 110, 100], { name: "Nest" }), at: [100, 60, 50] },
  { path: "Line/Cap:1", shape: block([30, 35, 40], { name: "Cap" }), at: [100, 60, 380] },
  { path: "Line/Fixture:1", shape: block([150, 140, 260], { name: "Fixture" }), at: [400, 60, 230] },
  { path: "Line/Arm (SUB):1/Foot:1", shape: block([90, 95, 300]), at: [0, -600, 150] },
  { path: "Line/Arm (SUB):1/Beam 300:1", shape: block([300, 40, 45], { lean: [20, 0, 3] }), at: [150, -600, 330] },
  { path: "Line/Tray:1", shape: block([210, 205, 200], { name: "Tray" }), at: [290, -600, 100] },
  { path: "Line/Lid:1", shape: block([55, 45, 20], { name: "Lid" }), at: [290, -600, 215] },
  { path: "Line/Table (SUB):1/Drive:1", shape: block([130, 125, 160]), at: [0, -200, 80] },
  { path: "Line/Table (SUB):1/Plate:1", shape: block([260, 260, 12], { name: "Table Plate", lean: [6, 4, 0] }), at: [0, -200, 190] },
];
const mover = (id: string, group: object) => ({ ...known, id, name: id, modelledAt: 0, ...group });
const CARRIAGE = "Line/Gantry (SUB):1/Carriage (SUB):1";
const pass = (id: string, thing: string, to: string, after: string) => ({ id, do: "pass", thing, to, start: { after }, time: 0.1, by: "you" });
const motion = MotionFile.parse({
  format: 1,
  belts: [],
  groups: [
    mover("x", { kind: "slide", parts: [CARRIAGE], axis: [1, 0, 0], travel: 500 }),
    mover("z", { kind: "slide", parts: [`${CARRIAGE}/Gripper:1`], axis: [0, 0, -1], travel: 200, on: "x" }),
    mover("arm", { kind: "turn", parts: ["Line/Arm (SUB):1/Beam 300:1"], axis: [0, 0, 1], origin: [0, -600, 330], travel: 180 }),
    mover("table", { kind: "turn", parts: ["Line/Table (SUB):1/Plate:1"], axis: [0, 0, 1], origin: [0, -200, 190], travel: 360, spins: true }),
    { ...known, id: "cap", name: "cap", kind: "carried", parts: ["Line/Cap:1"] },
    { ...known, id: "lid", name: "lid", kind: "carried", parts: ["Line/Lid:1"] },
  ],
  stations: [{ name: "Fixture", at: [400, 60, 380] }],
  steps: [
    move("x-pick", "x", 100, { first: true }, { approved: { by: "Engineer A", at: "2026-01-01T00:00:00.000Z" } }),
    move("z-pick", "z", 100, { after: "x-pick" }),
    pass("take", "cap", "z", "z-pick"),
    move("z-up", "z", 0, { after: "take" }),
    move("x-place", "x", 400, { after: "z-up" }),
    move("z-place", "z", 100, { after: "x-place" }),
    pass("put", "cap", "ground", "z-place"),
    move("z-home", "z", 0, { after: "put" }),
    pass("lift", "lid", "arm", "z-home"),
    move("swing", "arm", 90, { after: "lift" }),
    move("index", "table", 90, { after: "lift" }),
    pass("drop", "lid", "table", "swing"),
    move("back", "arm", 0, { after: "drop" }),
    move("on", "table", 180, { after: "drop" }),
  ],
});
const before = listOf(parts);

function update(change: (part: Placed) => Partial<Placed> | undefined, answers?: UpdateAnswers) {
  const after = listOf(parts.map((part) => ({ ...part, ...change(part) })));
  const kept = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { motion, look: { format: 1 }, placement: { format: 1 } }, answers);
  const now = MotionFile.parse(kept.machine.motion);
  /** The new end of each step that has one. */
  const ends = Object.fromEntries(now.steps.flatMap((step, at) => { const was = motion.steps[at]!; return step.do === "move" && was.do === "move" && step.to !== was.to ? [[step.id, step.to]] : []; }));
  return { ...kept, motion: now, ends, plays: playing(now, after), ids: kept.questions.map(({ id }) => id) };
}
const by = (way: Point, ...names: string[]) => (part: Placed) => (names.some((name) => part.path.startsWith(`Line/${name}`)) ? { at: add(part.at, way) } : undefined);
const reach = (questions: UpdateQuestion[]) => questions.filter((question) => question.asks === "reach");

test("a nest that moved along a slide's way gives that slide a new end, as a question", () => {
  const updated = update(by([30, 0, 0], "Nest", "Cap"));
  expect(updated.questions).toEqual([{ id: "reach:take:x", things: ["x"], asks: "reach", does: "takes", thing: "cap", passes: ["take"], steps: ["x-pick"], travel: 500, to: 100, off: [30, 0, 0], suggested: 130 }]);
  expect(updated.motion.toCheck).toEqual(updated.questions);
  expect(updated.ends).toEqual({ "x-pick": 130 });
  // Nobody approved that end.
  expect(updated.motion.steps[0]).not.toHaveProperty("approved");
  // It is put down where it was put before.
  const was = playing(motion, before);
  expect(updated.plays("Line/Cap:1", 9)).toEqual(was("Line/Cap:1", 9));

  const left = update(by([30, 0, 0], "Nest", "Cap"), { "reach:take:x": 100 });
  expect([left.ends, left.motion.toCheck, left.motion.steps[0]]).toEqual([{}, undefined, motion.steps[0]]);
  // An end past the travel is no answer.
  expect(update(by([30, 0, 0], "Nest", "Cap"), { "reach:take:x": 900 }).ends).toEqual({ "x-pick": 130 });
});

test("a place something is put down at is asked about too, also one that only a fixed part marks", () => {
  const updated = update(by([-20, 0, 40], "Fixture"));
  expect(updated.motion.stations).toEqual([{ name: "Fixture", at: [380, 60, 420] }]);
  expect(updated.questions).toMatchObject([
    { id: "reach:put:z", does: "puts", steps: ["z-place"], to: 100, off: [-20, 0, 40], suggested: 60 },
    { id: "reach:put:x", does: "puts", steps: ["x-place"], to: 400, off: [-20, 0, 0], suggested: 380 },
  ]);
  expect(updated.plays("Line/Cap:1", 9)).toEqual([380, 60, 420]);
});

test("a turn gets a new end when that alone brings it there", () => {
  // The arm puts the lid down 290 mm from its pivot. The table went where that is 10 degrees further round.
  const [cos, sin] = [Math.cos(Math.PI / 18), Math.sin(Math.PI / 18)];
  const updated = update(by([-290 * sin, 290 * (cos - 1), 0], "Table"));
  expect(updated.questions).toMatchObject([{ id: "reach:drop:arm", does: "puts", steps: ["swing"], to: 90, suggested: 100 }]);
  const off = update(by([0, 25, 0], "Tray", "Lid"));
  // Nothing turned the arm yet when it takes the lid.
  expect(off.questions).toMatchObject([{ id: "reach:lift", things: ["arm"], steps: [], off: [0, 25, 0] }]);
});

test("a place no one step can reach is one question that changes nothing", () => {
  const updated = update(by([0, 25, 0], "Nest", "Cap"));
  expect(updated.questions).toEqual([{ id: "reach:take", things: ["z"], asks: "reach", does: "takes", thing: "cap", passes: ["take"], steps: [], travel: 200, to: 100, off: [0, 25, 0], suggested: 100 }]);
  expect(updated.motion.steps).toEqual(motion.steps);
  expect(update(by([0, 25, 0], "Nest", "Cap"), { "reach:take": 100 }).motion.toCheck).toBeUndefined();
  // Past the end of its travel is out of reach too.
  expect(update(by([-150, 0, 0], "Nest", "Cap")).questions).toMatchObject([{ id: "reach:take", steps: [], off: [-150, 0, 0] }]);
  // What one step can do is asked first, and what is left after it then.
  expect(update(by([30, 25, 0], "Nest", "Cap")).questions).toMatchObject([{ id: "reach:take:x", suggested: 130 }, { id: "reach:take", steps: [], off: [0, 25, 0] }]);
});

test("what moved together, or only is drawn elsewhere on its travel, is no question", () => {
  expect(update(() => undefined).ids).toEqual([]);
  expect(update(by([200, 50, 10], "")).ids).toEqual([]);
  expect(update(by([30, 0, 0], "Gantry", "Nest", "Cap", "Fixture")).ids).toEqual([]);
  // The nest without its cap, and what nobody takes anything from.
  expect(update(by([30, 0, 0], "Nest", "Arm (SUB):1/Foot")).ids).toEqual([]);
  expect(update(by([50, 0, 0], "Gantry (SUB):1/Carriage")).ids).toEqual(["place:x"]);
  // The table is drawn a quarter further, and its own frame turned with it.
  expect(update(({ path }) => (path.endsWith("Table (SUB):1/Plate:1") ? { turn: 90 } : undefined)).ids).toEqual(["place:table"]);
});

test("many hand-overs that miss by as much are one question", () => {
  const rows = [0, 1, 2].map((at) => 200 + at * 100);
  const caps = rows.map((x, at): Placed => ({ path: `Line/Cap:${at + 1}`, shape: block([30, 35, 40], { name: "Cap" }), at: [x, 60, 380] }));
  const many = [...parts.filter(({ path }) => !path.includes("Cap")), ...caps];
  let last: object = { first: true };
  const steps = rows.flatMap((x, at) => {
    const made = [move(`x${at}`, "x", x, last as never), move(`z${at}`, "z", 100, { after: `x${at}` }), pass(`take${at}`, `cap${at}`, "z", `z${at}`), move(`up${at}`, "z", 0, { after: `take${at}` }), pass(`away${at}`, `cap${at}`, "away", `up${at}`)];
    last = { after: `away${at}` };
    return made;
  });
  const work = MotionFile.parse({ ...motion, stations: [], steps, groups: [...motion.groups.slice(0, 2), ...caps.map(({ path }, at) => ({ ...known, id: `cap${at}`, name: `Cap ${at}`, kind: "carried", parts: [path] }))] });
  const [older, newer] = [listOf(many), listOf(many.map((part) => (part.path.includes("Cap") || part.path.includes("Nest") ? { ...part, at: add(part.at, [30, 0, 0]) } : part)))];
  const { questions, machine } = keepWork({ match: matchParts(older, newer), before: older, after: newer, up: "z" }, { motion: work, look: { format: 1 }, placement: { format: 1 } });
  expect(reach(questions)).toMatchObject([{ passes: ["take0", "take1", "take2"], steps: ["x0", "x1", "x2"], to: 200, suggested: 230 }]);
  expect(mainCycle(machine.motion)!.steps.flatMap((step) => (step.do === "move" && step.group === "x" ? [step.to] : []))).toEqual([230, 330, 430]);
});

test("the suggested end stays on a travel with more digits than an answer has", () => {
  // The cap went right to the end of the travel, which is rounded up at the third digit.
  const travel = 157.2958;
  const work = MotionFile.parse({ ...motion, stations: [], groups: motion.groups.map((group) => (group.id === "x" ? { ...group, travel } : group)), steps: motion.steps.slice(0, 3) });
  const after = listOf(parts.map((part) => ({ ...part, ...by([travel - 100, 0, 0], "Nest", "Cap")(part) })));
  const kept = (answers?: UpdateAnswers) => keepWork({ match: matchParts(before, after), before, after, up: "z" }, { motion: work, look: { format: 1 }, placement: { format: 1 } }, answers);
  expect(kept().questions).toMatchObject([{ id: "reach:take:x", travel, suggested: travel }]);
  expect(MotionFile.parse(kept().machine.motion).steps[0]).toMatchObject({ to: travel });
  expect(kept({ "reach:take:x": travel }).machine.motion!.toCheck).toBeUndefined();
});

test("what lies on a slide from the start is asked about when only the slide is drawn elsewhere", () => {
  // A fork stands at its top with a pallet on it, and the newer file draws the fork halfway down, and the pallet not.
  const old = [parts[0]!, { path: "Line/Lift (SUB):1/Mast:1", shape: block([80, 80, 900]), at: [0, 0, 450] as Point }, { path: "Line/Lift (SUB):1/Fork:1", shape: block([300, 200, 20], { lean: [9, 4, 0] }), at: [170, 0, 500] as Point }, { path: "Line/Pallet:1", shape: block([280, 190, 100], { lean: [3, 2, 0] }), at: [170, 0, 560] as Point }];
  const work = MotionFile.parse({ format: 1, belts: [], stations: [], groups: [mover("fork", { kind: "slide", parts: ["Line/Lift (SUB):1/Fork:1"], axis: [0, 0, 1], travel: 140, modelledAt: 140 }), { ...known, id: "pallet", name: "Pallet", kind: "carried", parts: ["Line/Pallet:1"], on: "fork" }], steps: [move("down", "fork", 0, { first: true })] });
  const redrawn = (moves: string[], answers?: UpdateAnswers) => {
    const [older, newer] = [listOf(old), listOf(old.map((part) => (moves.some((name) => part.path.includes(name)) ? { ...part, at: add(part.at, [0, 0, -70]) } : part)))];
    const kept = keepWork({ match: matchParts(older, newer), before: older, after: newer, up: "z" }, { motion: work, look: { format: 1 }, placement: { format: 1 } }, answers);
    return { ids: kept.questions.map(({ id }) => id), questions: kept.questions, motion: MotionFile.parse(kept.machine.motion), newer };
  };
  expect(redrawn(["Fork"]).questions).toMatchObject([{ id: "place:fork" }, { id: "reach:start:pallet", things: ["fork"], does: "takes", thing: "pallet", passes: [], steps: [], off: [0, 0, 70] }]);
  // With the motion where the fork is drawn, the pallet lies where it plays. And one that went along is on it still.
  const moved = redrawn(["Fork"], { "place:fork": "moved" });
  expect([moved.ids, playing(moved.motion, moved.newer)("Line/Pallet:1", 0)[2]]).toEqual([["place:fork"], 560]);
  const both = redrawn(["Fork", "Pallet"]);
  expect([both.ids, playing(both.motion, both.newer)("Line/Pallet:1", 0)[2]]).toEqual([["place:fork"], 560]);
});

test("a turn that goes all the way round gets there past its start too", () => {
  // The arm puts the lid down at 10 degrees of 360. The table went back to where that is 350.
  const sin = Math.sin(Math.PI / 18);
  const round = MotionFile.parse({
    ...motion,
    groups: motion.groups.map((group) => (group.id === "arm" ? { ...group, travel: 360 } : group)),
    steps: motion.steps.map((step) => (step.id === "swing" ? { ...step, to: 10 } : step)),
  });
  const after = listOf(parts.map((part) => (part.path.startsWith("Line/Table") ? { ...part, at: add(part.at, [0, -2 * 290 * sin, 0]) } : part)));
  const kept = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { motion: round, look: { format: 1 }, placement: { format: 1 } });
  expect(reach(kept.questions)).toMatchObject([{ id: "reach:drop:arm", steps: ["swing"], to: 10, suggested: 350 }]);
});

test("each of several cycles comes through an update as it would alone, and only its own answers change it", () => {
  const saved = threeCycles(motion);
  const nest = by([30, 0, 0], "Nest", "Cap");
  const after = listOf(parts.map((part) => ({ ...part, ...nest(part) })));
  const carry = (work: SavedMotion, answers?: UpdateAnswers) => keepWork({ match: matchParts(before, after), before, after, up: "z" }, { motion: work, look: { format: 1 }, placement: { format: 1 } }, answers);

  const all = carry(saved);
  for (const { id } of saved.cycles) {
    const alone = cycleOf(carry(cycleOf(saved, id)!).machine.motion!)!;
    const { toCheck = [], ...among } = cycleOf(all.machine.motion!, id)!;
    expect({ ...among, ...(alone.toCheck && { toCheck: toCheck.map((one) => ({ ...one, id: one.id.replace(/@.*/, "") })) }) }).toEqual(alone);
  }
  expect(all.questions.map(({ id }) => id)).toEqual(["reach:take:x", "reach:take:x@c2"]);

  const answered = carry(saved, { "reach:take:x@c2": 100 });
  const text = (work: typeof all) => cyclesOf(work.machine.motion).map((cycle) => JSON.stringify(cycle));
  expect(text(answered)[0]).toBe(text(all)[0]);
  expect(text(answered)[2]).toBe(text(all)[2]);
  expect(cyclesOf(answered.machine.motion)[1]).toEqual(saved.cycles[1]);
});

test("an update that moved nothing the cycles use leaves each to the byte", () => {
  const saved = threeCycles(motion);
  const after = listOf([...parts, { path: "Line/Sign:1", shape: block([20, 30, 70]), at: [-900, 700, 35] }]);
  const { machine } = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { motion: saved, look: { format: 1 }, placement: { format: 1 } });
  expect(JSON.stringify(cyclesOf(machine.motion))).toBe(JSON.stringify(saved.cycles));
});
