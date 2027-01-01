import { type Group, LookFile, mainCycle, MotionFile, placesOf, type UpdateAnswers } from "@kinemate/schema";
import type { Move } from "@kinemate/schema/moves";
import type { Machine } from "@kinemate/workspace";
import { describe, expect, test } from "vitest";
import { keepWork, placed } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { add, ARM, before, cell, type Change, film, known, machine, motion, move, moved, playsAsBefore, revised, screw, SLIDE, swung, update } from "./test-cell.ts";
import { bar, block, listOf, type Placed, playing } from "./test-parts.ts";

/** The small machine's motion with something else in its groups. */
const withGroup = (id: string, change: Partial<Group>): Machine => ({ ...machine, motion: MotionFile.parse({ ...motion, groups: motion.groups.map((group) => (group.id === id ? { ...group, ...change } : group)) }) });
/** A motion of only these groups and steps, on `parts`, carried over to `now`. */
function carried(parts: Placed[], now: Placed[], groups: object[], steps: object[] = [], { answers, match }: { answers?: UpdateAnswers; match?: ReturnType<typeof matchParts> } = {}) {
  const [older, newer] = [listOf(parts), listOf(now)];
  const work = MotionFile.parse({ format: 1, belts: [], stations: [], groups: groups.map((group) => ({ ...known, ...group })), steps });
  const kept = keepWork({ match: match ?? matchParts(older, newer), before: older, after: newer, up: "z" }, { ...machine, motion: work }, answers);
  // The answers a person can give always make a motion that can be saved.
  return { ...kept, motion: MotionFile.parse(kept.machine.motion), work, older, newer };
}
const base = cell[0]!;

describe("a unit whose parts went different ways", () => {
  /** The pusher on the other side of its line: each part of it looks the same there. */
  const mirrored = revised(({ path, at: [x, y, z] }) => (path.startsWith("Cell/Pusher") ? { at: [-x, y, z] } : undefined));

  test("asks which way it goes now, and goes there", () => {
    const updated = update(mirrored);
    expect(updated.questions).toEqual([{ id: "way:pusher", things: ["pusher"], asks: "way", from: [1, 0, 0], suggested: [-1, 0, 0] }]);
    expect(updated.motion.toCheck).toEqual(updated.questions);
    const face = `${SLIDE}/Face 80:1`;
    expect(film(face, playing(updated.motion, updated.after))).toEqual(film(face, playing(motion, before)).map(([x, y, z]) => [-x!, y, z]));
    const stays = update(mirrored, { answers: { "way:pusher": [1, 0, 0] } });
    expect(stays.group("pusher")).toMatchObject({ axis: [1, 0, 0] });
    expect(stays.motion.toCheck).toBeUndefined();
    expect(update(mirrored, { answers: { "way:pusher": [0, 0, 0] } }).motion.toCheck).toHaveLength(1);
  });

  test("asks nothing when only one of them moved along", () => {
    // The column stands elsewhere, and the arm on it is drawn turned, with every part of it.
    const updated = update(revised((part) => swung(90, ARM)(part) ?? moved([0, 0, -5], "Cell/Robot (SUB):1/Column")(part)));
    expect(updated.ids).toEqual(["place:arm"]);
  });

  test("the jaws of a mirrored gripper close towards each other still", () => {
    // Mirrored across its own middle, the gripper stands as it did, but for the jaws, which changed sides.
    const updated = update(revised(({ path, at: [x, y, z] }) => (path.startsWith("Cell/Robot") ? { at: [x, 1000 - y, z] } : undefined)));
    expect(updated.questions).toMatchObject([{ asks: "way", things: ["jaw1"], from: [0, 1, 0], suggested: [0, -1, 0] }, { asks: "way", things: ["jaw2"], from: [0, -1, 0], suggested: [0, 1, 0] }]);
  });
});

describe("a slide and what holds it", () => {
  const named = (name: string, at: Point, sides: Point): Placed => ({ path: `Cell/Unit (SUB):1/${name}:1`, shape: block(sides, { name }), at });
  const cabinets = cell.filter(({ path }) => path.includes("Cabinet"));
  const slide = (parts: string[], more: object) => [{ id: "slide", name: "Slide", kind: "slide", parts: parts.map((name) => `Cell/Unit (SUB):1/${name}:1`), axis: [1, 0, 0], modelledAt: 0, ...more }];
  const by = (move: Point, ...names: string[]) => (part: Placed) => (names.some((name) => part.path.includes(`/${name}`)) ? { ...part, at: add(part.at, move) } : part);

  test("asks where a carriage stands that is drawn elsewhere on its rail, and never which way it goes", () => {
    const rail = [named("Rail", [0, 0, 0], [1000, 60, 40]), named("Carriage", [-400, 0, 30], [80, 70, 20])];
    const column = [named("Rail", [0, 0, 500], [60, 60, 1000]), named("Carriage", [60, 0, 100], [60, 200, 40])];
    for (const [unit, axis] of [[rail, [1, 0, 0]], [column, [0, 0, 1]]] as const) for (const at of [100, 300, 400]) {
      const old = [base, ...cabinets, ...unit];
      const { questions, motion } = carried(old, old.map(by(axis.map((value) => value * at) as Point, "Carriage")), slide(["Carriage"], { axis, travel: 800 }));
      expect(questions).toEqual([{ id: "place:slide", things: ["slide"], asks: "place", places: [{ thing: "slide", travel: 800, from: 0, to: at }], suggested: "same" }]);
      expect(motion.groups[0]).toMatchObject({ axis, modelledAt: at, startsAt: 0 });
    }
    // At the other end of a plain rail it lies just as it does in a mirrored unit: only a person knows.
    const old = [base, ...cabinets, ...rail];
    const { questions } = carried(old, old.map(by([800, 0, 0], "Carriage")), slide(["Carriage"], { travel: 800 }));
    expect(questions).toMatchObject([{ asks: "way", from: [1, 0, 0], suggested: [1, 0, 0], others: [[-1, 0, 0]] }, { asks: "place", places: [{ from: 0, to: 800 }], suggested: "same" }]);
  });

  test("asks nothing when only a sensor on it changed sides", () => {
    const old = [base, ...cabinets, named("Rail", [0, 0, 0], [1000, 60, 40]), named("Carriage", [-400, 0, 30], [80, 70, 20]), named("Sensor", [-400, 45, 30], [20, 20, 20])];
    expect(carried(old, old.map(by([0, -90, 0], "Sensor")), slide(["Carriage", "Sensor"], { travel: 800 })).questions).toEqual([]);
  });

  test("asks which way it goes when it was mirrored, however many screws are in its face", () => {
    for (const count of [0, 1, 2, 4, 6]) {
      const screws = Array.from({ length: count }, (_, at): Placed => ({ path: `Cell/Unit (SUB):1/Screw M8:${at + 1}`, shape: screw, at: [-145, at * 12 - 30, 300] }));
      const old = [base, ...cabinets, named("Bracket", [-300, 0, 135], [40, 80, 270]), named("Body", [-300, 0, 300], [100, 60, 60]), named("Rod", [-200, 0, 300], [100, 12, 12]), named("Face", [-155, 0, 300], [10, 80, 80]), ...screws];
      const now = old.map((part) => (part.path.includes("/Unit") ? { ...part, at: [-part.at[0], part.at[1], part.at[2]] as Point } : part));
      const parts = ["Rod", "Face"];
      const groups = slide(parts, { travel: 50 }).map((group) => ({ ...group, parts: [...group.parts, ...screws.map(({ path }) => path)] }));
      const { questions, motion, newer } = carried(old, now, groups, [move("out", "slide", 50, { first: true })]);
      expect([count, questions]).toEqual([count, [{ id: "way:slide", things: ["slide"], asks: "way", from: [1, 0, 0], suggested: [-1, 0, 0] }]]);
      const face = playing(motion, newer);
      expect([face("Cell/Unit (SUB):1/Face:1", 0)[0], face("Cell/Unit (SUB):1/Face:1", 1)[0]]).toEqual([155, 105]);
    }
  });

  test("asks where a lift stands also when some of what rides on it is missing from its motion", () => {
    const old = [base, ...cabinets, named("Column", [0, 0, 400], [80, 80, 800]), named("Table", [100, 0, 500], [120, 300, 40]), named("Roller", [100, 160, 500], [100, 20, 30]), named("Pulley", [100, -170, 500], [40, 40, 40]), named("Shaft", [130, -180, 500], [20, 60, 20])];
    for (const to of [0, 75]) {
      const updated = carried(old, old.map(by([0, 0, to - 150], "Table", "Roller", "Pulley", "Shaft")), slide(["Table", "Roller"], { axis: [0, 0, 1], travel: 150, modelledAt: 150 }));
      expect(updated.questions).toMatchObject([{ id: "place:slide", places: [{ travel: 150, from: 150, to }], suggested: "same" }]);
      expect(updated.motion.groups[0]).toMatchObject({ modelledAt: to, axis: [0, 0, 1] });
    }
  });
});

test("a clamp on a carriage whose cylinder got longer is asked how far it turns", () => {
  const on = (name: string, sides: Point, at: Point): Placed => ({ path: `Cell/Carriage (SUB):1/${name}:1`, shape: block(sides, { name }), at });
  const unit = (stroke: number) => [base, on("Plate", [200, 200, 10], [0, 0, 100]), on(`Clamp Cylinder 32x${stroke}`, [40, 40, 100 + stroke], [0, 0, 155 + stroke / 2]), on("Clamp Arm", [150, 20, 20], [95, 0, 165])];
  const [plate, cylinder, arm] = unit(50).slice(1).map(({ path }) => path);
  const carriage = { id: "carriage", name: "Carriage", kind: "slide", parts: [plate, cylinder], axis: [1, 0, 0], travel: 500, modelledAt: 0 };
  const clamp = { id: "clamp", name: "Clamp", kind: "turn", parts: [arm], axis: [0, 1, 0], origin: [20, 0, 165], travel: 60, modelledAt: 0, on: "carriage" };
  // The cylinder is a part of the carriage, so nobody but a person knows which of the two it moves.
  expect(carried(unit(50), unit(80), [carriage, clamp]).questions).toMatchObject([{ id: "travel:carriage", suggested: 500 }, { id: "travel:clamp", suggested: 60 }]);
});

describe("a handle on a door", () => {
  const DOOR = "Cell/Box (SUB):1/Door (SUB):1";
  const on = (name: string, shape: Placed["shape"], at: Point): Placed => ({ path: `${DOOR}/${name}`, shape, at });
  /** The grip hangs down from its pin. It, the latch behind the door and the collar look the same from the left and the right. */
  const [grip, latch, collar] = [block([30, 70, 120], { name: "Grip", lean: [0, -15, 18] }), block([20, 12, 44], { name: "Latch", lean: [0, 1, -4] }), block([50, 6, 50], { name: "Collar" })];
  const handle = (copy: number, x: number, z: number): Placed[] => [on(`Handle (SUB):${copy}/Grip:1`, grip, [x, -938, z - 40]), on(`Handle (SUB):${copy}/Latch:1`, latch, [x, -900, z + 10]), on(`Collar:${copy}`, collar, [x, -952, z])];
  const sheet = (lean: Point) => on("Sheet:1", block([480, 20, 440], { name: "Sheet", lean }), [300, -940, 440]);
  const inside = ["Meter", "Vent", "Holder", "Lamp"].map((name, at) => on(`${name}:1`, block([90 - at * 9, 20 + at, 80 + at * 7], { name, lean: [1, 2, 3] }), [150 + at * 60, -920, 300 + at * 40]));
  const housing: Placed = { path: "Cell/Box (SUB):1/Housing:1", shape: block([1100, 400, 700], { name: "Housing" }), at: [500, -700, 400] };
  const old = [base, housing, sheet([4, -6, 5]), ...inside, ...handle(1, 500, 400)];
  const lock = (copy: number, origin: Point) => ({ id: `lock${copy}`, name: `Lock ${copy}`, kind: "turn", parts: [`${DOOR}/Handle (SUB):${copy}`], axis: [0, 1, 0], origin, travel: 90, modelledAt: 0, on: "door" });
  const door = { id: "door", name: "Door", kind: "turn", parts: [DOOR], axis: [0, 0, -1], origin: [50, -960, 0], travel: 120, modelledAt: 0 };
  const turns = [door, lock(1, [500, -950, 400])];
  const isHandle = ({ path }: Placed) => /Handle|Collar/.test(path);
  const handled = (parts: Placed[], change: (part: Placed) => Partial<Placed>) => parts.map((part) => (isHandle(part) ? { ...part, ...change(part) } : part));
  const leaning = ({ shape }: Placed, [x, y, z]: Point) => ({ ...shape, lean: [shape.lean[0] * x, shape.lean[1] * y, shape.lean[2] * z] as Point });
  /** The questions about the handles, and how each one turns. */
  const kept = (was: Placed[], now: Placed[], groups: object[] = turns) => {
    const { questions, motion } = carried(was, now, groups);
    return { asked: questions.filter(({ things }) => !things.includes("door")), locks: motion.groups.slice(1).map((group) => (group.kind === "turn" ? [group.axis, group.origin] : [])) };
  };

  test("that went another way than the door still turns the way it did", () => {
    for (const by of [[-12, 15, 0], [40, 15, 0], [-12, 15, 60]] as Point[]) {
      // The door got bigger, on other hinges, and what is in it went a third way.
      const now = old.map((part) => (part.path.endsWith("Sheet:1") ? on("Sheet:1", block([570, 20, 620], { name: "Sheet", lean: [2, -6, 3] }), [280, -925, 450]) : { ...part, at: add(part.at, isHandle(part) ? by : inside.includes(part) ? [-45, 15, 0] : [0, 0, 0]) }));
      const { asked, locks } = kept(old, now);
      expect([by, asked.map(({ asks }) => asks), locks]).toEqual([by, ["travel"], [[[0, 1, 0], add([500, -950, 400], by)]]]);
      // Nothing is left of the door and what is behind it.
      expect(kept(old, [base, ...now.filter((part) => part.path.includes("Handle"))])).toEqual({ asked: [], locks });
    }
  });

  test("drawn again with its own axes the other way, or as the other of two copies, turns the way it did", () => {
    for (const by of [[0, 0, 0], [25, 0, 10]] as Point[]) {
      const redrawn = handled(old, (part) => ({ at: add(part.at, by), turn: 180, shape: leaning(part, [-1, -1, 1]) }));
      expect(kept(old, redrawn)).toEqual({ asked: [], locks: [[[0, 1, 0], add([500, -950, 400], by)]] });
      const two = [...old, ...handle(2, 200, 550)];
      const swapped = [...old.filter((part) => !isHandle(part)), ...handle(1, 200, 550), ...handle(2, 500, 400)].map((part) => (isHandle(part) ? { ...part, at: add(part.at, by) } : part));
      const { asked, locks } = kept(two, swapped, [...turns, lock(2, [200, -950, 550])]);
      expect([asked, locks.map(([axis]) => axis)]).toEqual([[], [[0, 1, 0], [0, 1, 0]]]);
    }
  });

  test("on the other side of a door that looks the same there keeps its way, and that is a question", () => {
    const seal = on("Seal:1", block([460, 4, 420], { name: "Seal" }), [300, -928, 440]);
    for (const plates of [[sheet([0, 0, 0])], [sheet([0, 0, 0]), seal]]) {
      const plain = [base, housing, ...plates, ...inside, ...handle(1, 500, 400)];
      expect(kept(plain, handled(plain, ({ at }) => ({ at: add(at, [-400, 0, 0]) })))).toEqual({ asked: [{ id: "way:lock1", things: ["lock1"], asks: "way", from: [0, 1, 0], suggested: [0, 1, 0], others: [[0, -1, 0]] }], locks: [[[0, 1, 0], [100, -950, 400]]] });
    }
  });

  test("that was really turned round, or mirrored with its door, turns the other way", () => {
    // Half a turn about the pin's upright puts the grip on the other side of the sheet.
    const round = kept(old, handled(old, ({ at: [x, y, z] }) => ({ at: [1000 - x, -1880 - y, z], turn: 180 })));
    expect(round.locks).toEqual([[[0, -1, 0], [500, -930, 400]]]);
    const mirrored = old.map((part) => (part.path.startsWith(DOOR) ? { ...part, at: [1000 - part.at[0], part.at[1], part.at[2]] as Point, shape: leaning(part, [-1, 1, 1]) } : part));
    const { questions, motion } = carried(old, mirrored, turns);
    expect(questions).toEqual([]);
    expect(motion.groups).toMatchObject([{ axis: [0, 0, 1], origin: [950, -960, 0] }, { axis: [0, -1, 0], origin: [500, -950, 400] }]);
  });
});

test("a belt that went another way than the lift it is on still runs the way it did, with its top where it is now", () => {
  const on = (name: string, sides: Point, at: Point, lean: Point = [0, 0, 0]): Placed => ({ path: `Cell/Lift (SUB):1/${name}:1`, shape: block(sides, { name, lean }), at });
  const old = [base, on("Column", [80, 80, 1500], [-300, 0, 750]), on("Table", [500, 300, 20], [0, 0, 500], [3, 2, 1]), on("Rib", [400, 20, 60], [0, 0, 460], [5, 1, 1]), on("Belt", [450, 200, 10], [0, 0, 540])];
  const lift = { ...known, id: "lift", name: "Lift", kind: "slide", parts: [old[2]!.path, old[3]!.path], axis: [0, 0, 1], travel: 300, modelledAt: 0 };
  const work = MotionFile.parse({ format: 1, stations: [], steps: [], groups: [lift], belts: [{ ...known, id: "belt", name: "Belt", parts: [old[4]!.path], direction: [1, 0, 0], surface: 545, speed: 100, on: "lift" }] });
  const [before, after] = [listOf(old), listOf(old.map((part) => (part.path.includes("Belt") ? { ...part, at: add(part.at, [30, 0, 25]) } : part)))];
  const { questions, machine: now } = keepWork({ match: matchParts(before, after), before, after, up: "z" }, { ...machine, motion: work });
  expect([questions, now.motion!.belts]).toMatchObject([[], [{ direction: [1, 0, 0], surface: 570 }]]);
});

describe("two things nobody can tell apart", () => {
  const [plate, pin] = [block([10, 60, 40], { name: "Plate", lean: [1, 2, 3] }), bar(30, 5, { name: "Pin" })];
  /** A stop: a plate with a pin that points along -X, or along -Y when it is turned. */
  const stop = (name: string, [x, y]: [number, number], turn = 0): Placed[] =>
    [{ shape: plate, by: 0, end: "Plate:1" }, { shape: pin, by: -20, end: "Pin:1" }].map(({ shape, by, end }) => ({ path: `Cell/${name}/${end}`, shape, turn, at: turn ? [x, y + by, 200] : [x + by, y, 200] }));
  const [LEFT, RIGHT, NORTH, SOUTH] = ["Left Stop (SUB):1", "Right Stop (SUB):1", "Stop North (SUB):1", "Stop South (SUB):1"].map((name) => `Cell/${name}`) as [string, string, string, string];
  const old = [base, ...stop("Left Stop (SUB):1", [0, 200]), ...stop("Right Stop (SUB):1", [0, -200])];
  const stops = [{ id: "left", name: "Left", kind: "slide", parts: [LEFT], axis: [0, 0, 1], travel: 20, modelledAt: 0 }, { id: "right", name: "Right", kind: "slide", parts: [RIGHT], axis: [0, 0, 1], travel: 20, modelledAt: 0 }];
  const partsOf = ({ groups }: MotionFile) => groups.map(({ parts }) => parts);

  test("get the parts of the ones they were said to be, and not only the names", () => {
    // Each new stop is as near to both old ones.
    const now = [base, ...stop("Stop North (SUB):1", [300, 0]), ...stop("Stop South (SUB):1", [-300, 0])];
    const asked = carried(old, now, stops);
    expect(asked.questions).toEqual([{ id: `which:${LEFT}`, things: ["left", "right"], asks: "which", old: [LEFT, RIGHT], new: [NORTH, SOUTH], suggested: [NORTH, SOUTH] }]);
    expect(partsOf(asked.motion)).toEqual([[NORTH], [SOUTH]]);
    const said = carried(old, now, stops, [], { answers: { [`which:${LEFT}`]: [SOUTH, NORTH] } });
    expect(partsOf(said.motion)).toEqual([[SOUTH], [NORTH]]);
    expect(said.motion.toCheck).toBeUndefined();
    // What the left one is no more leaves it, and nobody asks for its pin.
    const gone = carried(old, now, stops, [], { answers: { [`which:${LEFT}`]: [null, NORTH] } });
    expect(partsOf(gone.motion)).toEqual([[LEFT], [NORTH]]);
    expect(gone.questions).toEqual(asked.questions);
  });

  test("turn their motion too when the answer says they turned", () => {
    const now = [base, ...stop("Stop North (SUB):1", [285, 15], 90), ...stop("Stop South (SUB):1", [-315, 15], 90)];
    const match = { ...matchParts(listOf(old), listOf(now)), parts: [], assemblies: [], unsure: [{ old: [LEFT, RIGHT], new: [NORTH, SOUTH] }] };
    const said = carried(old, now, stops.map((stop) => ({ ...stop, axis: [1, 0, 0] })), [], { match, answers: { [`which:${LEFT}`]: [SOUTH, NORTH] } });
    expect(said.motion.groups).toMatchObject([{ parts: [SOUTH], axis: [0, 1, 0] }, { parts: [NORTH], axis: [0, 1, 0] }]);
  });
});

describe("a cylinder of another size", () => {
  const sized = (stroke: number, { long, rod, at = 0 }: { long: number; rod: Placed["shape"]; at?: number }): Change[] => [
    { path: `Cell/Pusher (SUB):1/Cylinder ${stroke} Body:1`, shape: block([long, 60, 60], { name: `Cylinder ${stroke} Body` }) },
    { path: `${SLIDE}/Rod 12-${stroke}:1`, shape: rod, at: [100 + at, 0, 300] },
  ];
  const pusher = (stroke: number, how: Parameters<typeof sized>[1]) => {
    const [body, bar] = sized(stroke, how);
    return (part: Placed): Change | undefined => (part.path.endsWith("Body:1") ? body : part.path.endsWith("Rod 12-50:1") ? bar : part.path.startsWith(SLIDE) ? { at: add(part.at, [how.at ?? 0, 0, 0]) } : undefined);
  };
  const face = `${SLIDE}/Face 80:1`;

  test("drawn at its new end goes back to the place it went back to before", () => {
    const work: Machine = { ...withGroup("pusher", { modelledAt: 50 }) };
    const drawn = revised((part) => pusher(40, { long: 90, rod: bar(90, 6, { name: "Rod 12-40" }), at: -10 })(part));
    const updated = update(drawn, { work, answers: { "travel:pusher": 40 } });
    // It is drawn 10 mm further back because its travel is 10 mm shorter, so there is nothing to ask.
    expect(updated.ids).toEqual(["travel:pusher"]);
    expect(updated.group("pusher")).toMatchObject({ travel: 40, modelledAt: 40 });
    const [was, is] = [playing(mainCycle(work.motion)!, before), playing(updated.motion, updated.after)];
    expect(is(face, 4.5)).toEqual(was(face, 4.5));
    // With the travel it had, it is a place on it.
    expect(update(drawn, { work }).questions).toMatchObject([{ asks: "travel", travel: 50 }, { asks: "place", places: [{ from: 50, to: 40 }] }]);
    // Drawn even further back, it says from where it was drawn before.
    const back = update(revised(pusher(40, { long: 90, rod: bar(90, 6, { name: "Rod 12-40" }), at: -20 })), { work, answers: { "travel:pusher": 40 } });
    expect(back.questions[1]).toMatchObject({ places: [{ travel: 40, from: 50, to: 30 }] });
    expect(playing(back.motion, back.after)(face, 4.5)).toEqual(was(face, 4.5));
  });

  test("asks how far it goes also when it is so much bigger that it counts as another part", () => {
    const { questions, changes, group } = update(revised(pusher(200, { long: 400, rod: bar(420, 14, { name: "Rod 28-200" }) })));
    expect(questions).toMatchObject([{ id: "travel:pusher", travel: 50, named: 200, suggested: 50, parts: [{ old: `${SLIDE}/Rod 12-50:1`, new: `${SLIDE}/Rod 12-200:1` }, { old: "Cell/Pusher (SUB):1/Cylinder 50 Body:1", new: "Cell/Pusher (SUB):1/Cylinder 200 Body:1", was: [100, 60, 60], is: [400, 60, 60] }] }]);
    expect(group("pusher").parts).toEqual([SLIDE]);
    expect(changes).toEqual([]);
  });

  test("takes what it carries at its new end too", () => {
    const work = withGroup("pusher", { carries: { from: 50, way: "pushes" } } as Partial<Group>);
    const bigger = revised(pusher(100, { long: 150, rod: bar(150, 6, { name: "Rod 12-100" }) }));
    expect(update(bigger, { work, answers: { "travel:pusher": 100 } }).group("pusher")).toMatchObject({ travel: 100, carries: { from: 100, way: "pushes" } });
  });

  test("in a loop that a pin closes gets no start of its own", () => {
    const [O, P, A] = [[0, -42.9, 0], [68, -288.5, 0], [52, -72.8, 0]] as [Point, Point, Point];
    const loop = (long: number): Placed[] => [base, { path: "Cell/Lever:1", shape: block([70, 40, 10]), at: [20, -60, 0] }, { path: "Cell/Body:1", shape: block([40, 100, 40]), at: [65, -240, 0] }, { path: "Cell/Rod 80:1", shape: block([10, long, 10], { name: "Rod 80" }), at: [57, -150, 0] }];
    const groups = [
      { id: "lever", name: "Lever", kind: "turn", parts: ["Cell/Lever:1"], axis: [0, 0, 1], origin: O, travel: 90, modelledAt: 0 },
      { id: "body", name: "Body", kind: "turn", parts: ["Cell/Body:1"], axis: [0, 0, 1], origin: P, travel: 10, modelledAt: 5 },
      { id: "rod", name: "Rod", kind: "slide", parts: ["Cell/Rod 80:1"], axis: [P[0] - A[0], P[1] - A[1], 0], travel: 80, modelledAt: 80, on: "body", pinnedTo: { group: "lever", at: A } },
    ];
    // The steps turn the lever, so the pin moves the rod.
    const steps = [move("turn", "lever", 60, { first: true }), move("back", "lever", 0, { after: "turn" })];
    const { motion: now, questions } = carried(loop(150), loop(160), groups, steps, { answers: { "travel:rod": 100 } });
    expect(questions.map(({ id }) => id)).toEqual(["travel:rod"]);
    expect(now.groups[2]).toMatchObject({ travel: 100, modelledAt: 80 });
    expect(now.groups[2]).not.toHaveProperty("startsAt");
    expect(placesOf(now).position("rod", 0)).toBe(80);
  });
});

test("what lost its parts moves no other part that has their name now", () => {
  const table = block([60, 60, 20], { name: "Stop" });
  const at = (copy: number, y: number): Placed => ({ path: `Cell/Stop:${copy}`, shape: table, at: [500, y, 40] });
  const group = (copy: number) => ({ id: `stop${copy}`, name: `Stop ${copy}`, kind: "slide", parts: [`Cell/Stop:${copy}`], axis: [0, 0, 1], travel: 20, modelledAt: 0 });
  // The second stop is gone, and the third, which stands still, has its number now.
  const updated = carried([base, at(1, 0), at(2, 300), at(3, 600)], [base, at(1, 0), at(2, 600)], [group(1), group(2)], [move("up", "stop2", 20, { first: true })]);
  expect(updated.questions).toMatchObject([{ asks: "which", things: ["stop2"], new: [], suggested: [null] }]);
  const plays = playing(updated.motion, updated.newer);
  expect(plays("Cell/Stop:2", 1)).toEqual(plays("Cell/Stop:2", 0));
  expect(updated.motion.steps).toEqual(updated.work.steps);
  // Its name is still there to read.
  expect(updated.motion.groups[1]!.parts[0]).toContain("Stop:2");
  const said = carried([base, at(1, 0), at(2, 300), at(3, 600)], [base, at(1, 0), at(2, 600)], [group(1), group(2)], [], { answers: { "which:stop2": ["Cell/Stop:2"] } });
  expect(said.motion.groups[1]!.parts).toEqual(["Cell/Stop:2"]);
});

describe("a place on its travel", () => {
  test("is asked about too when it was drawn a little to the side as well, and it goes to that side", () => {
    const updated = update(revised(moved([30, 3, 0], SLIDE)));
    expect(updated.questions).toMatchObject([{ id: "place:pusher", places: [{ from: 0, to: 30 }], suggested: "same" }]);
    playsAsBefore(updated, [`${SLIDE}/Face 80:1`], [0, 3, 0]);
  });

  test("of a turn counts from a mm where it went furthest, not from a degree", () => {
    // The gripper is 330 mm out, so 0.9 degrees are 5 mm there.
    expect(update(revised(swung(0.9, ARM))).questions).toMatchObject([{ id: "place:arm", places: [{ from: 0, to: 0.9 }] }]);
    expect(update(revised(swung(0.05, ARM))).ids).toEqual([]);
  });

  test("at the end of a travel with many digits is on it", () => {
    const work = { ...machine, motion: MotionFile.parse({ ...motion, steps: [], groups: motion.groups.map((group) => (group.id === "arm" ? { ...group, travel: 57.2958 } : group)) }) };
    const updated = update(revised(swung(57.2958, ARM)), { work });
    expect(updated.questions).toMatchObject([{ places: [{ travel: 57.2958, from: 0, to: 57.2958 }], suggested: "same" }]);
    expect(updated.group("arm")).toMatchObject({ modelledAt: 57.2958, startsAt: 0 });
  });
});

test("an open question about which part is which has the names of today after another update", () => {
  const swapped = revised(({ path }) => (path.startsWith(SLIDE) ? null : undefined));
  const first = update(swapped);
  const open = { ...first.motion, toCheck: [{ id: "which:x", things: ["jaw1"], asks: "which" as const, old: ["Cell/Old:1"], new: ["Cell/Cabinet (SUB):1/Module 1:1", "Cell/Fence (SUB):1/Post:1"], suggested: ["Cell/Cabinet (SUB):1/Module 1:1"] }] };
  const after = listOf(swapped.flatMap((part) => (part.path.endsWith("Post:1") ? [] : [{ ...part, path: part.path.replace("Cabinet", "Cabinet B") }])));
  const { machine: now } = keepWork({ match: matchParts(first.after, after), before: first.after, after, up: "z" }, { ...first.machine, motion: open });
  expect(now.motion!.toCheck!.find(({ id }) => id === "which:x")).toMatchObject({ new: ["Cell/Cabinet B (SUB):1/Module 1:1"], suggested: ["Cell/Cabinet B (SUB):1/Module 1:1"] });
});

test("an open question about a way turns with the machine in the next update", () => {
  const first = update(revised(({ path, at: [x, y, z] }) => (path.startsWith("Cell/Pusher") ? { at: [-x, y, z] } : undefined)));
  const open = { ...first.motion, toCheck: [...first.motion.toCheck!, { id: "reach:out", things: ["pusher"], asks: "reach" as const, does: "takes" as const, thing: "carton", passes: ["x"], steps: [], travel: 50, to: 0, off: [3, 0, 1] as Point, suggested: 0 }] };
  const quarter = listOf(cell.map(({ path, at: [x, y, z], turn = 0, ...part }) => ({ ...part, path, at: (path.startsWith("Cell/Pusher") ? [-y, -x, z] : [-y, x, z]) as Point, turn: turn + 90 })));
  const { machine: now } = keepWork({ match: matchParts(first.after, quarter), before: first.after, after: quarter, up: "z" }, { ...first.machine, motion: open });
  expect(now.motion!.groups[0]).toMatchObject({ axis: [0, -1, 0] });
  expect(now.motion!.toCheck).toMatchObject([{ asks: "way", from: [0, 1, 0], suggested: [0, -1, 0] }, { asks: "reach", off: [0, 3, 1] }]);
});

test("a thing that lists only a sketch gives no question", () => {
  const work = withGroup("carton", { parts: ["Cell/Layout Sketch:1"] });
  const updated = update(cell, { work });
  expect(updated.ids).toEqual([]);
  expect(updated.group("carton").parts).toEqual(["Cell/Layout Sketch:1"]);
});

test("a whole machine that turned in its file takes its views, its front and its floor along", () => {
  const turned = revised(({ at: [x, y, z], turn = 0 }) => ({ at: [-y, x, z + 50], turn: turn + 90 }));
  const pose = { position: [0, -2000, 1000], target: [0, 0, 300] } as const;
  const look = LookFile.parse({
    format: 1,
    views: [{ id: "v1", name: "Front", position: [1, -5, 2], target: [1, 0, 0.5] }],
    tours: [{ id: "showcase", shots: [{ id: "s1", title: "All", from: [0, -1, 0], move: "hold", seconds: 4, camera: { start: pose, end: pose } }] }],
  });
  const updated = update(turned, { work: { ...machine, look, placement: { format: 1, up: "z", front: "-y", floor: -20 } } });
  expect(updated.ids).toEqual([]);
  expect(updated.machine.look.views).toMatchObject([{ position: [5, 1, 2.05], target: [0, 1, 0.55] }]);
  expect(updated.machine.look.tours![0]!.shots).toMatchObject([{ from: [1, 0, 0], camera: { start: { position: [2000, 0, 1050], target: [0, 0, 350] } } }]);
  expect(updated.machine.placement).toEqual({ format: 1, up: "z", front: "+x", floor: 30 });
  expect(updated.changes).toMatchObject([{ kind: "moved", parts: cell.length, turned: true }]);
  // Nobody chose a front: it is where Kinemate would put it, and that turned too.
  expect(update(turned).machine.placement).toEqual({ format: 1, up: "z", front: "+x", floor: 30 });
  // A post that a designer moved as well changes nothing about that.
  const post = turned.map((part) => (part.path.endsWith("Post:2") ? { ...part, at: add(part.at, [10, 0, 0]) } : part));
  const shifted = update(post, { work: { ...machine, look } });
  expect([shifted.ids, shifted.machine.look.views, shifted.machine.placement.front]).toEqual([[], updated.machine.look.views, "+x"]);
  // One cabinet that stayed where it was: then the machine didn't turn as one.
  const cabinet = turned.map((part, at) => (part.path.includes("Cabinet") ? cell[at]! : part));
  expect(update(cabinet, { work: { ...machine, look } }).machine.look.views).toEqual(look.views);
});

test("a very short travel that gets longer still starts at its start", () => {
  const rail: Placed = { path: "Cell/Unit (SUB):1/Rail:1", shape: block([1000, 60, 40], { name: "Rail" }), at: [0, 0, 0] };
  const pin = (long: number): Placed => ({ path: "Cell/Unit (SUB):1/Pin:1", shape: block([long, 20, 20], { name: "Pin" }), at: [0, 60, 0] });
  const groups = [{ id: "pin", name: "Pin", kind: "slide", parts: [pin(80).path], axis: [1, 0, 0], travel: 0.5, modelledAt: 0 }];
  const steps = [move("out", "pin", 0.5, { first: true }), move("back", "pin", 0, { after: "out" })];
  const { motion: now } = carried([base, rail, pin(80)], [base, rail, pin(120)], groups, steps, { answers: { "travel:pin": 1 } });
  expect(now.groups[0]).toMatchObject({ travel: 1, modelledAt: 0 });
  expect(now.steps).toMatchObject([{ to: 1 }, { to: 0 }]);
});

test("a machine laid on its side keeps what is up, also when its front points between two sides", () => {
  // Up is +Y in the newer file, and the front points halfway between -X and +Z.
  const half = Math.SQRT1_2;
  const kept = keepWork({ match: matchParts(before, before), before, after: before, up: "z" }, { ...machine, placement: { format: 1, up: "z", front: "-y", floor: 0 } });
  expect(kept.machine.placement).toEqual({ format: 1, up: "z", front: "-y", floor: 0 });
  const went: Move = [-half, half, 0, 0, 0, 0, 1, 0, half, half, 0, 0];
  expect(placed({ format: 1, up: "z", front: "-y", floor: 0 }, "z", { machineWent: went, up: "y" })).toEqual({ format: 1, up: "y", floor: 0 });
});
