import { EMPTY_MOTION, type MotionFile, timing, type TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { tourSet } from "./tour-set";

const finding = { evidence: "Seen", sure: "high" as const };
/** Pallets on a belt: one with a carton on it, one that waits on the ground, and a copy, which has no parts of its own. */
const motion: MotionFile = {
  ...EMPTY_MOTION,
  belts: [{ id: "infeed", name: "Infeed", parts: ["Line/Infeed"], ...finding, direction: [1, 0, 0], surface: 700, speed: 100 }],
  groups: [
    { id: "pallet", name: "Pallet", parts: ["Line/Pallet:1"], ...finding, kind: "carried", on: "infeed", copies: [{ id: "next", at: "Start" }] },
    { id: "carton", name: "Carton", parts: ["Line/Carton:1"], ...finding, kind: "carried", on: "pallet" },
    { id: "waiting", name: "Waiting", parts: ["Line/Pallet:2"], ...finding, kind: "carried" },
  ],
  stations: [{ name: "Start", at: [0, 0, 700] }],
  steps: [{ id: "run", do: "run", belt: "infeed", start: { first: true }, time: 4, by: "you" }],
};
const shots: TourShot[] = [
  { id: "whole", title: "Line", from: [-1, -1, 1], move: "orbit", seconds: 6 },
  { id: "infeed", title: "Infeed", from: [0, -1, 1], move: "slide", step: "run", seconds: 6 },
];
const pose: CameraPose = { position: [0, -5, 1], target: [0, 0, 1] };

/** What the made tour becomes, with a 3D view that sees everything from the first side it is asked for. */
function settled(view: Partial<PreviewHandle> | null) {
  const stage = view && ({ shotOf: () => pose, shotsOf: (_, sides) => sides.map(() => pose), clearWay: () => ({ way: 0, glass: [] }), fliesPast: () => false, ...view } satisfies Partial<PreviewHandle>);
  const { settle } = tourSet({ view: { current: stage as PreviewHandle | null }, motion, placement: { up: "z", front: "-y" }, timing: timing(motion.steps) });
  const work = settle(shots);
  let steps = 0;
  for (let next = work.next(); ; next = work.next(), steps++) if (next.done) return { shots: next.value, steps };
}

describe("the made tour, once the 3D view looked along it", () => {
  it("shows what a belt carries with it, and what stands on that, but nothing that isn't on it", () => {
    expect(settled({}).shots).toEqual([shots[0], { ...shots[1], parts: ["Line/Infeed", "Line/Pallet:1", "Line/Carton:1"] }]);
  });

  it("asks for each side once, the shot's own first", () => {
    const asked: (readonly number[])[][] = [];
    settled({ shotsOf: (_, sides) => (asked.push([...sides]), sides.map(() => pose)) });
    expect(asked).toHaveLength(1);
    expect(asked[0]![0]).toEqual([0, -1, 1]);
    expect(new Set(asked[0]!.map(String)).size).toBe(9);
    expect(asked[0]).toHaveLength(9);
  });

  it("takes one step for each shot and one for the cuts, so the page can draw in between", () => {
    expect(settled({ fliesPast: () => true })).toMatchObject({ steps: 3, shots: [{ id: "whole" }, { id: "infeed", transition: "cut" }] });
  });

  it("is not there without a 3D view", () => {
    expect(settled(null).shots).toBeNull();
  });
});
