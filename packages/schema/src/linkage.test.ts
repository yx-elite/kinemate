import { describe, expect, it } from "vitest";
import { MotionFile, type MotionStep, proposalProblems } from "./index.ts";
import { type DrawnBox, movedPoint, placesOf } from "./places.ts";

// Loops a pin closes, each drawn closed, with Z the axis of every turn.
const finding = { evidence: "Seen in the drawing", sure: "high" as const };
const move = (id: string, group: string, to: number, start: MotionStep["start"] = { first: true }): MotionStep => ({ id, do: "move", group, to, profile: "even", start, time: 1, by: "you" });
const machine = (groups: object[], steps: MotionStep[]) => MotionFile.parse({ format: 1, belts: [], groups, stations: [], steps });
/** How far apart the pin's two sides are at `t`: the pinned group's point, and the same point on the group it is pinned to. */
const gapAt = (places: ReturnType<typeof placesOf>, a: string, b: string, at: readonly [number, number, number], t: number) => {
  const moves = places.at(t);
  const [one, other] = [a, b].map((id) => movedPoint(moves.get(id)?.move ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], at));
  return Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]);
};

// A cylinder on a swivel flange pushes a lever: the body swings about its pivot pin P, the rod
// slides along the body, and its end A is pinned to the lever, which turns about its shaft O.
const O = [0, -42.9, 0] as const;
const P = [68, -288.5, 0] as const;
const A = [52, -72.8, 0] as const;
const cylinder = (steps: MotionStep[], body: { modelledAt: number; travel: number } = { modelledAt: 5, travel: 10 }) =>
  machine(
    [
      { ...finding, id: "lever", name: "Lever", kind: "turn", parts: ["Lever:1"], axis: [0, 0, 1], origin: O, travel: 90, modelledAt: 0 },
      { ...finding, id: "body", name: "Cylinder body", kind: "turn", parts: ["Body:1"], axis: [0, 0, 1], origin: P, ...body },
      { ...finding, id: "rod", name: "Rod", kind: "slide", parts: ["Rod:1"], axis: [A[0] - P[0], A[1] - P[1], 0], travel: 80, modelledAt: 0, on: "body", pinnedTo: { group: "lever", at: A } },
    ],
    steps,
  );

describe("a pinned loop", () => {
  it("moves a cylinder's lever and swings its body so the rod end stays on the lever pin the whole stroke", () => {
    const motion = cylinder([move("out", "rod", 80), move("back", "rod", 0, { after: "out" })]);
    expect(proposalProblems({ ...motion, cycle: motion.steps })).toEqual([]);
    const places = placesOf(motion);
    expect(places.position("lever", 1)).toBeCloseTo(84.4, 1);
    expect(places.position("body", 1) - 5).toBeCloseTo(2.2, 1);
    // The body swings one way, then back past where it started.
    const swing = Array.from({ length: 21 }, (_, at) => places.position("body", at / 20) - 5);
    expect(Math.min(...swing)).toBeCloseTo(-2.4, 1);
    for (let t = 0; t <= 2; t += 0.05) expect(gapAt(places, "rod", "lever", A, t)).toBeLessThan(1e-4);
    // Back where it was drawn at the end of the cycle.
    expect(places.position("lever", 2)).toBeCloseTo(0, 6);
    expect(places.pins).toEqual([]);
  });

  it("says when the pin takes a group past its travel", () => {
    const places = placesOf(cylinder([move("out", "rod", 80)], { modelledAt: 0, travel: 10 }));
    expect(places.pins).toEqual([{ pin: "rod", driver: "rod", kind: "past", group: "body", to: expect.closeTo(-2.4, 1), at: expect.any(Number) }]);
  });

  it("says where a loop comes apart: a rod too long for its lever", () => {
    // A lever only 15 mm long: its pin can't go far enough for the whole stroke.
    const motion = cylinder([move("out", "rod", 80)], { modelledAt: 90, travel: 180 });
    const places = placesOf(machine([{ ...motion.groups[0], origin: [A[0] - 15, A[1], 0], travel: 360, spins: true }, ...motion.groups.slice(1)], motion.steps));
    expect(places.pins.filter((pin) => pin.kind === "apart")).toEqual([{ pin: "rod", driver: "rod", kind: "apart", at: expect.any(Number) }]);
    // It stops where the loop last closed.
    const end = places.pins[0].at;
    expect(places.position("rod", 1)).toBe(80);
    expect(gapAt(places, "rod", "lever", A, end / 80)).toBeLessThan(1e-4);
  });

  it("stands as drawn with no steps, and moves the cylinder when the lever has the steps instead", () => {
    expect(placesOf(cylinder([])).position("lever", 0.5)).toBe(0);
    const places = placesOf(cylinder([move("turn", "lever", 84.3)]));
    expect(places.position("rod", 1)).toBeCloseTo(80, 0);
  });

  it("drives a piston from a crank that spins, the same every turn", () => {
    // A 50 mm crank at the middle, a 150 mm rod, and a piston that slides along X: 200 mm out as drawn, 100 mm at the far end.
    const motion = machine(
      [
        { ...finding, id: "crank", name: "Crank", kind: "turn", parts: ["Crank:1"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 360, modelledAt: 0, spins: true },
        { ...finding, id: "conrod", name: "Rod", kind: "turn", parts: ["Rod:1"], axis: [0, 0, 1], origin: [50, 0, 0], travel: 360, modelledAt: 180, on: "crank", spins: true, pinnedTo: { group: "piston", at: [200, 0, 0] } },
        { ...finding, id: "piston", name: "Piston", kind: "slide", parts: ["Piston:1"], axis: [1, 0, 0], travel: 100, modelledAt: 100 },
      ],
      [move("spin", "crank", 720)],
    );
    expect(proposalProblems({ ...motion, cycle: motion.steps })).toEqual([]);
    const places = placesOf(motion);
    // At a quarter turn the piston is √(150² − 50²) from the crank's middle.
    expect(places.position("piston", 0.125)).toBeCloseTo(100 + Math.sqrt(150 ** 2 - 50 ** 2) - 200, 6);
    expect(places.position("piston", 0.625)).toBeCloseTo(places.position("piston", 0.125), 6);
    expect(places.position("piston", 0.25)).toBeCloseTo(0, 6);
    for (let t = 0; t <= 1; t += 0.01) expect(gapAt(places, "conrod", "piston", [200, 0, 0], t)).toBeLessThan(1e-4);
    expect(places.pins).toEqual([]);
  });

  it("lets a piston drive a short crank right up to its dead centre, where the crank swings far for a little of the piston", () => {
    // A 3 mm crank drawn straight up, a 150 mm rod, and a piston along X that pushes it to 0.04 mm short of dead centre.
    // Its last whole millimetre swings the crank about 39 degrees, more than one step may.
    const x0 = Math.sqrt(150 ** 2 - 3 ** 2);
    const travel = 153 - 0.04 - x0;
    const motion = machine(
      [
        { ...finding, id: "crank", name: "Crank", kind: "turn", parts: ["Crank:1"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 180, modelledAt: 90 },
        { ...finding, id: "conrod", name: "Rod", kind: "turn", parts: ["Rod:1"], axis: [0, 0, 1], origin: [0, 3, 0], travel: 360, modelledAt: 180, on: "crank", spins: true, pinnedTo: { group: "piston", at: [x0, 0, 0] } },
        { ...finding, id: "piston", name: "Piston", kind: "slide", parts: ["Piston:1"], axis: [1, 0, 0], travel, modelledAt: 0 },
      ],
      [move("push", "piston", travel)],
    );
    const places = placesOf(motion);
    expect(places.pins).toEqual([]);
    // Near dead centre the crank lies almost flat: about 9 degrees from it.
    expect(places.position("crank", 1)).toBeLessThan(12);
    expect(gapAt(places, "conrod", "piston", [x0, 0, 0], 1)).toBeLessThan(1e-4);
  });

  it("closes a four-bar all the way round as its crank turns", () => {
    // Ground pivots 100 mm apart, a 30 mm crank, a 100 mm coupler and an 80 mm rocker.
    const rocker = [100, 0, 0] as const;
    const crankPin = [0, 30, 0] as const;
    // Where the coupler meets the rocker as drawn: 100 mm from the crank pin and 80 mm from the rocker's pivot.
    const d = Math.hypot(rocker[0] - crankPin[0], rocker[1] - crankPin[1]);
    const along = (100 ** 2 - 80 ** 2 + d ** 2) / (2 * d);
    const up = Math.sqrt(100 ** 2 - along ** 2);
    const ex = [(rocker[0] - crankPin[0]) / d, (rocker[1] - crankPin[1]) / d];
    const meet = [crankPin[0] + ex[0] * along - ex[1] * up, crankPin[1] + ex[1] * along + ex[0] * up, 0] as const;
    const motion = machine(
      [
        { ...finding, id: "crank", name: "Crank", kind: "turn", parts: ["Crank:1"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 360, modelledAt: 0, spins: true },
        { ...finding, id: "coupler", name: "Coupler", kind: "turn", parts: ["Coupler:1"], axis: [0, 0, 1], origin: crankPin, travel: 360, modelledAt: 180, on: "crank", spins: true, pinnedTo: { group: "rocker", at: meet } },
        { ...finding, id: "rocker", name: "Rocker", kind: "turn", parts: ["Rocker:1"], axis: [0, 0, 1], origin: rocker, travel: 120, modelledAt: 60 },
      ],
      [move("turn", "crank", 360)],
    );
    const places = placesOf(motion);
    for (let t = 0; t <= 1; t += 0.01) expect(gapAt(places, "coupler", "rocker", meet, t)).toBeLessThan(1e-4);
    expect(places.position("rocker", 1)).toBeCloseTo(60, 6);
    expect(places.pins).toEqual([]);
  });
});

// The crank again, drawn with its piston all the way in: a 50 mm crank, a 150 mm rod, and a piston that goes
// 100 mm out along X and back for each turn. A box stands 10 mm ahead of it.
describe("a group that carries, moved by a pin or a belt", () => {
  const press = (steps: MotionStep[], carries: { from: number; way?: "pushes" }, { startsAt, box = [[130, -20, -20], [170, 20, 20]] }: { startsAt?: number; box?: DrawnBox } = {}) =>
    placesOf(
      machine(
        [
          { ...finding, id: "crank", name: "Crank", kind: "turn", parts: ["Crank:1"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 360, modelledAt: 0, startsAt, spins: true },
          { ...finding, id: "conrod", name: "Rod", kind: "turn", parts: ["Rod:1"], axis: [0, 0, 1], origin: [-50, 0, 0], travel: 360, modelledAt: 180, on: "crank", spins: true, pinnedTo: { group: "piston", at: [100, 0, 0] } },
          { ...finding, id: "piston", name: "Piston", kind: "slide", parts: ["Piston:1"], axis: [1, 0, 0], travel: 100, modelledAt: 0, carries },
          { ...finding, id: "box", name: "Box", kind: "carried", parts: ["Box:1"] },
        ],
        steps,
      ),
      new Map<string, DrawnBox>([["piston", [[90, -20, -20], [120, 20, 20]]], ["box", box]]),
    );
  const boxAt = (places: ReturnType<typeof placesOf>, t: number) => movedPoint(places.thing("box", t)!.move, [0, 0, 0])[0];
  const times = Array.from({ length: 201 }, (_, at) => at / 100);

  it("pushes the box out as the crank turns, and leaves it there as it goes back", () => {
    const places = press([move("half", "crank", 180), move("rest", "crank", 360, { after: "half" })], { from: 10, way: "pushes" });
    for (const t of times) expect(boxAt(places, t)).toBeCloseTo(t > 1 ? 90 : Math.max(0, places.position("piston", t) - 10), 3);
    expect(places.held.get("box")).toEqual([{ from: 0, on: "ground" }, { from: expect.any(Number), on: "piston", why: "piston" }, { from: 1, on: "ground", why: "piston" }]);
  });

  it("takes the box out and brings it back, each time round, also from either end of the piston's way", () => {
    for (const from of [10, 0, 100]) {
      const places = press([{ ...move("spin", "crank", 720), time: 2 }], { from }, { box: [[120 + from, -20, -20], [160 + from, 20, 20]] });
      // Right at an end it holds the box a hair further in: the numbers of a pinned loop are never exact.
      for (const t of times) expect(Math.abs(boxAt(places, t) - Math.max(0, places.position("piston", t) - from))).toBeLessThan(from === 10 ? 0.001 : 0.051);
      expect(places.held.get("box")!.map(({ on }) => on)).toEqual(["ground", "piston", "ground", "piston", "ground"]);
    }
  });

  it("starts the cycle with the box on a piston that its crank starts all the way out", () => {
    // The box stands 5 mm ahead of the piston there. It comes back in with it, to 10 mm.
    const places = press([move("in", "crank", 360)], { from: 10 }, { startsAt: 180, box: [[225, -20, -20], [265, 20, 20]] });
    expect(places.thing("box", 0)).toMatchObject({ on: "piston" });
    for (const t of times.slice(0, 101)) expect(boxAt(places, t)).toBeCloseTo(Math.max(10, places.position("piston", t)) - 100, 3);
    expect(places.thing("box", 1)).toMatchObject({ on: "ground" });
  });

  it("carries on a turn that follows its belt as on one with its own steps", () => {
    const arm = { ...finding, id: "arm", name: "Arm", kind: "turn", parts: ["Arm:1"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 360, modelledAt: 0, carries: { from: 30, way: "pushes" } };
    const belt = { ...finding, id: "belt", name: "Belt", parts: ["Belt:1"], direction: [1, 0, 0], surface: 0, speed: 90 };
    const box = { ...finding, id: "box", name: "Box", kind: "carried", parts: ["Box:1"] };
    const run = (id: string, start: MotionStep["start"]): MotionStep => ({ id, do: "run", belt: "belt", start, time: 1, by: "you" });
    // A rim of 360 mm: the arm turns a degree for each mm the belt runs, 90 degrees a run.
    const follows = MotionFile.parse({ format: 1, belts: [belt], groups: [{ ...arm, drivenBy: { belt: "belt", diameter: 360 / Math.PI } }, box], stations: [], steps: [run("one", { first: true }), run("two", { after: "one", wait: 0.5 })] });
    const steps = machine([arm, box], [move("one", "arm", 90), move("two", "arm", 180, { after: "one", wait: 0.5 })]);
    const drawn = new Map<string, DrawnBox>([["arm", [[0, -10, 0], [100, 10, 20]]], ["box", [[-20, 60, 0], [20, 100, 20]]]]);
    const [driven, own] = [placesOf(follows, drawn), placesOf(steps, drawn)];
    expect(own.held.get("box")![1]).toEqual({ from: expect.closeTo(1 / 3, 5), on: "arm", why: "arm" });
    expect(driven.held).toEqual(own.held);
    for (const t of times) driven.thing("box", t * 1.25)!.move.forEach((value, at) => expect(value).toBeCloseTo(own.thing("box", t * 1.25)!.move[at]!, 3));
  });
});
