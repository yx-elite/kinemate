import { type DrawnBox, MotionFile, motionFromProposal, Proposal } from "@kinemate/schema";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cycleOf, posesAt } from "./poses.ts";

// The sample conveyor: the belt brings the pallet 500 mm to Station 1 in 3 s, then the stopper drops
// 20 mm while the arm swings 90° about a pin 10 mm along X.
const finding = { evidence: "Seen in the drawing", sure: "high" as const };
const proposal = Proposal.parse({
  belts: [{ ...finding, id: "top", name: "Upper belt", parts: ["Conveyor/Belt:1"], direction: [-1, 0, 0], surface: 900 }],
  groups: [
    { ...finding, id: "stop1", name: "Stopper 1", kind: "slide", parts: ["Conveyor/Stopper Rod:1"], axis: [0, 1, 0], travel: 20, modelledAt: 20 },
    { ...finding, id: "arm", name: "Arm", kind: "turn", parts: ["Conveyor/Arm:1"], axis: [0, 0, 1], origin: [10, 0, 0], travel: 90, modelledAt: 0 },
    { ...finding, id: "pallets", name: "Pallets", kind: "carried", parts: ["Conveyor/Pallet:1"], on: "top" },
  ],
  stations: [{ name: "Station 1", at: [1000, 900, 0] }],
  cycle: [
    { id: "s1", do: "run", belt: "top", start: { first: true }, time: 3, why: "Brings the pallet in" },
    { id: "s2", do: "move", group: "stop1", to: 0, start: { after: "s1", wait: 0.2 }, time: 0.3, why: "Lets the pallet go" },
    { id: "s3", do: "move", group: "arm", to: 90, start: { with: "s2" }, time: 1, why: "Swings out" },
  ],
});
const motion = motionFromProposal("p001", proposal);
const boxes = new Map<string, DrawnBox>([["pallets", [[1340, 890, -160], [1660, 910, 160]]]]);
const cycle = cycleOf(motion, boxes);
const at = (t: number) => posesAt(cycle, t);
/** Where a point of the drawing, in mm, goes with a group's move at `t`, in mm. */
const moved = (t: number, group: string, point: [number, number, number]) => {
  const pose = at(t).get(group);
  const metres = new Vector3(...point).divideScalar(1000);
  return (pose ? metres.applyMatrix4(pose) : metres).multiplyScalar(1000).toArray().map((value) => Math.round(value * 10) / 10);
};

describe("posesAt", () => {
  it("starts with every group where the drawing shows it", () => {
    expect(at(0).size).toBe(0);
  });

  it("carries the pallet along the belt to the station, gently, while the belt runs", () => {
    expect(moved(1.5, "pallets", [1500, 900, 0])).toEqual([1250, 900, 0]);
    expect(moved(0.3, "pallets", [1500, 900, 0])[0]).toBeGreaterThan(1500 - 50);
    expect(moved(3, "pallets", [1500, 900, 0])).toEqual([1000, 900, 0]);
    expect(moved(4.2, "pallets", [1500, 900, 0])).toEqual([1000, 900, 0]);
  });

  it("slides the stopper down along its axis during its step, and holds it there", () => {
    expect(moved(3.2, "stop1", [0, 0, 0])).toEqual([0, 0, 0]);
    expect(moved(3.35, "stop1", [0, 0, 0])).toEqual([0, -10, 0]);
    expect(moved(4, "stop1", [0, 0, 0])).toEqual([0, -20, 0]);
  });

  it("turns the arm about its pin, so the pin stays put and its tip swings round", () => {
    expect(moved(4.2, "arm", [10, 0, 0])).toEqual([10, 0, 0]);
    expect(moved(4.2, "arm", [110, 0, 0])).toEqual([10, 100, 0]);
    expect(moved(3.7, "arm", [110, 0, 0])).toEqual([80.7, 70.7, 0]);
  });

  it("leaves a carried group alone when it doesn't know where its middle is", () => {
    expect(posesAt(cycleOf(motion), 1.5).has("pallets")).toBe(false);
  });

  it("shrinks a thing toward its own middle as it leaves the machine", () => {
    const leaving = MotionFile.parse({ ...motion, steps: [{ id: "out", do: "pass", thing: "pallets", to: "away", start: { first: true }, time: 1, by: "you" }] });
    const pose = posesAt(cycleOf(leaving, boxes), 0.5).get("pallets")!;
    const metres = (point: [number, number, number]) => new Vector3(...point).divideScalar(1000).applyMatrix4(pose).multiplyScalar(1000).toArray().map((value) => Math.round(value * 10) / 10);
    // Half gone: its middle stays put, and a corner is half as far from it.
    expect(metres([1500, 900, 0])).toEqual([1500, 900, 0]);
    expect(metres([1660, 910, 160])).toEqual([1580, 905, 80]);
    expect(posesAt(cycleOf(leaving, boxes), 2).get("pallets")!.determinant()).toBeLessThan(1e-9);
  });
});
