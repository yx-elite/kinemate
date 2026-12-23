import type { ShotWalk } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { type Point, wayOf } from "./tour-path";
import { addPoint, between, bumpsOf, firstWalk, goFurther, looksAt, movePoint, removePoint, splitWalk, spotsOf, stepOnFloor, strides, tallOf, turnPoint } from "./walk-edits";

const walk = (...points: [x: number, y: number, looks?: string][]): ShotWalk => ({ points: points.map(([x, y, looks]) => ({ at: [x * 1000, y * 1000, 0], ...(looks && { looks }) })), eye: 1600 });
/** Four metres along X, then four along Y: it looks at the robot from the second point on. */
const corner = walk([0, 0], [4, 0, "robot"], [4, 4, "robot"]);
const places = ({ points }: ShotWalk) => points.map(({ at }) => at.map((mm) => mm / 1000));

describe("the walk a shot starts with", () => {
  const first = (seconds: number, met?: number, toward: Point = [10, 0, 0]) => firstWalk([0, 0, 0], toward, seconds, "robot", () => met);

  it("goes to a little before what it looks at, at an easy pace, and starts nearer with more way than time", () => {
    expect(first(30)).toEqual({ points: [{ at: [0, 0, 0], looks: "robot" }, { at: [8500, 0, 0], looks: "robot" }], eye: 1600 });
    expect(places(first(5))).toEqual([[5, 0, 0], [8.5, 0, 0]]);
  });

  it("ends before the first thing in its way, unless it stands right in front", () => {
    // The place of the number 20 lies 5 metres on.
    expect(places(first(30, 20))).toEqual([[0, 0, 0], [4.2, 0, 0]]);
    expect(places(first(30, 2))).toEqual([[0, 0, 0], [8.5, 0, 0]]);
  });

  it("goes the way you look from nearly right above, and is as tall as the warnings on the way say", () => {
    expect(places(first(30, undefined, [0, 0.001, 0]))).toEqual([[0, 0, 0], [0, 1, 0]]);
    const tall: number[] = [];
    firstWalk([0, 0, 0], [10, 0, 0], 5, undefined, (_, high) => void tall.push(high));
    expect(tall).toEqual([tallOf(1600)]);
  });

  it("goes somewhere too when it looks straight down, and looks straight ahead with nothing to look at", () => {
    expect(places(first(30, undefined, [0, 0, 0]))).toEqual([[0, 0, 0], [1, 0, 0]]);
    expect(firstWalk([0, 0, 0], [10, 0, 0], 5, undefined, () => undefined).points.some((point) => "looks" in point)).toBe(false);
  });

  it("asks what is in the way at places close enough together that no gate slips between", () => {
    const asked: number[] = [];
    firstWalk([0, 0, 0], [10, 0, 0], 5, undefined, (along) => void along.forEach(([x], n) => n > 0 && asked.push(x - along[n - 1]![0])));
    expect(Math.max(...asked)).toBeLessThanOrEqual(0.25 + 1e-6);
  });
});

describe("the points of a walk", () => {
  it("move in whole mm, look at something else or straight ahead, and leave the walk before as it was", () => {
    expect(places(movePoint(corner, 1, [3.00049, 1, 0]))).toEqual([[0, 0, 0], [3, 1, 0], [4, 4, 0]]);
    expect(turnPoint(corner, 1, undefined).points[1]).toEqual({ at: [4000, 0, 0] });
    expect(turnPoint(corner, 0, "pallet").points[0]).toEqual({ at: [0, 0, 0], looks: "pallet" });
    expect(corner).toEqual(walk([0, 0], [4, 0, "robot"], [4, 4, "robot"]));
  });

  it("get one more between two of them, which looks where the one before does, up to twelve", () => {
    expect(addPoint(corner, 1, [5, 2, 0])).toEqual(walk([0, 0], [4, 0, "robot"], [5, 2, "robot"], [4, 4, "robot"]));
    const full = walk(...Array.from({ length: 12 }, (_, n): [number, number] => [n, 0]));
    expect(addPoint(full, 0, [0, 1, 0])).toBe(full);
    expect(goFurther(full)).toBe(full);
  });

  it("go on straight from the last one with the plus on the card, also where all stand in one place", () => {
    const [, end, further] = places(goFurther(walk([0, 0], [2, 0])));
    expect(end).toEqual([2, 0, 0]);
    expect(further).toEqual([3.5, 0, 0]);
    expect(places(goFurther(walk([1, 1], [1, 1])))[2]).toEqual([2.5, 1, 0]);
  });

  it("can be taken away down to two", () => {
    expect(removePoint(corner, 1)).toEqual(walk([0, 0], [4, 4, "robot"]));
    const least = walk([0, 0], [1, 0]);
    expect(removePoint(least, 0)).toBe(least);
  });

  it("have a handle halfway between each two", () => {
    expect(between(wayOf(walk([0, 0], [2, 0], [4, 0])))).toEqual([expect.closeTo(0.25, 3), expect.closeTo(0.75, 3)]);
  });
});

describe("an arrow key on a point", () => {
  const close = (step: Point | null, to: Point) => step!.forEach((at, axis) => expect(at).toBeCloseTo(to[axis]!, 6));

  it("moves it as you look at the floor: up is away from you and right is to your right", () => {
    // You look along Y, with Z up.
    close(stepOnFloor("ArrowUp", [0, 0, 0], [0, 5, 0], [0, 0, 1]), [0, 1, 0]);
    close(stepOnFloor("ArrowDown", [0, 0, 0], [0, 5, 0], [0, 0, 1]), [0, -1, 0]);
    close(stepOnFloor("ArrowRight", [0, 0, 0], [0, 5, 0], [0, 0, 1]), [1, 0, 0]);
    close(stepOnFloor("ArrowLeft", [0, 0, 0], [0, 5, 0], [0, 0, 1]), [-1, 0, 0]);
  });

  it("goes by the little way that is left in a view from right above", () => {
    close(stepOnFloor("ArrowUp", [0, 0, 0], [0, 0.0005, 0], [0, 0, 1]), [0, 1, 0]);
    close(stepOnFloor("ArrowRight", [0, 0, 0], [0, 0.0005, 0], [0, 0, 1]), [1, 0, 0]);
  });

  it("stays on the floor of a machine drawn with Y up, and is nothing for another key", () => {
    // You look away from Z, so X is on your right.
    close(stepOnFloor("ArrowRight", [0, 0, 0], [0, 0, -5], [0, 1, 0]), [1, 0, 0]);
    expect(stepOnFloor("a", [0, 0, 0], [0, 5, 0], [0, 0, 1])).toBeNull();
  });
});

describe("a walk split in two", () => {
  it("goes the same way in both halves, which meet where it was cut", () => {
    const [first, last] = splitWalk(corner, 0.25);
    expect(first.points[0]).toEqual(corner.points[0]);
    expect(last.points.slice(1)).toEqual(corner.points.slice(1));
    expect(first.points.at(-1)).toEqual(last.points[0]);
    // A quarter of the time is less than a quarter of the way, as it starts softly.
    expect(first.points[1]!.at[0]).toBeGreaterThan(1000);
    expect(first.points[1]!.at[0]).toBeLessThan(2200);
  });

  it("is cut at a point it is at, so no two points stand on top of each other", () => {
    const [first, last] = splitWalk(corner, 0.5);
    expect(first).toEqual(walk([0, 0], [4, 0, "robot"]));
    expect(last).toEqual(walk([4, 0, "robot"], [4, 4, "robot"]));
  });

  it("looks where the nearest point does", () => {
    expect([looksAt(corner, 0), looksAt(corner, 0.1), looksAt(corner, 0.4), looksAt(corner, 1)]).toEqual([undefined, undefined, "robot", "robot"]);
  });
});

describe("what a walk goes through", () => {
  const way = wayOf(walk([0, 0], [10, 0]));

  it("looks at each part of the way with the cycle as it stands when the walk is there", () => {
    const asked: [number, number, number][] = [];
    bumpsOf(way, [1, 5, 9], (along, at) => (asked.push([along[0]![0], along.at(-1)![0], at]), []));
    expect(asked.map((one) => one.map((at) => Math.round(at * 10) / 10))).toEqual([[0, 2.5, 1], [2.5, 7.5, 5], [7.5, 10, 9]]);
  });

  it("says for each thing where on the whole way it is met first, in the order of the way", () => {
    // The gate stands 6 metres on. The arm swings over the start of the walk as it starts, and over its end as it ends.
    const found = bumpsOf(way, [0, 5, 10], (along, at) => [
      ...along.flatMap(([x], near) => (at === 5 && Math.abs(x - 6) < 0.01 ? [{ path: "gate", near }] : [])),
      ...(at === 5 ? [] : [{ path: "arm", near: 0 }]),
    ]);
    expect(found).toEqual([{ path: "arm", share: expect.closeTo(0, 1) }, { path: "gate", share: expect.closeTo(0.6, 1) }]);
  });

  it("looks at a walk of a few steps as it starts, halfway and as it ends too", () => {
    const met = (metres: number) => {
      const asked: [places: number, at: number][] = [];
      bumpsOf(wayOf(walk([0, 0], [metres, 0])), [1, 5, 9], (along, at) => (asked.push([along.length, at]), []));
      return asked;
    };
    expect(met(0.2)).toEqual([[2, 1], [2, 5], [2, 9]]);
    expect(met(0.5)).toEqual([[2, 1], [2, 5], [2, 9]]);
  });

  it("finds nothing where a walk stands still", () => {
    expect(bumpsOf(wayOf(walk([1, 1], [1, 1])), [0, 1, 2], () => [{ path: "gate", near: 0 }])).toEqual([]);
  });

  it("warns once for things met close together, and not for what the shot looks through", () => {
    const bumps = [{ path: "cell/gate", share: 0.5 }, { path: "cell/post", share: 0.55 }, { path: "cell/table/leg", share: 0.9 }];
    expect(spotsOf(bumps, 10, [])).toEqual([{ share: 0.5, paths: ["cell/gate", "cell/post"] }, { share: 0.9, paths: ["cell/table/leg"] }]);
    expect(spotsOf(bumps, 10, ["cell/gate", "cell/table"])).toEqual([{ share: 0.55, paths: ["cell/post"] }]);
    // A name that only starts the same is another part.
    expect(spotsOf([{ path: "cell/gate 2", share: 0.5 }], 10, ["cell/gate"])).toHaveLength(1);
  });

  it("looks at places close together all along the way", () => {
    expect(strides(way)).toHaveLength(41);
  });
});
