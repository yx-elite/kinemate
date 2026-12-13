import { type DrawnBox, mergeProposal, MotionFile, Proposal } from "@kinemate/schema";
import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { cycleOf, movingParts, posesAt } from "./poses.ts";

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
const motion = mergeProposal(null, "p001", proposal);
const boxes = new Map<string, DrawnBox>([["pallets", [[1340, 890, -160], [1660, 910, 160]]]]);
const cycle = cycleOf(motion, boxes);
const at = (t: number) => posesAt(cycle, t);
/** Where a point of the drawing, in mm, goes with a group's move at `t`, in mm. */
const moved = (t: number, group: string, point: [number, number, number]) => {
  const pose = at(t).get(group)?.matrix;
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

  it("keeps a leaving thing at full size where it stands, and shows less of it, gently, until none is left", () => {
    const leaving = MotionFile.parse({ ...motion, steps: [{ id: "out", do: "pass", thing: "pallets", to: "away", start: { first: true }, time: 1, by: "you" }] });
    const poses = (t: number) => posesAt(cycleOf(leaving, boxes), t).get("pallets")!;
    // Half way, half of it shows, and every point of it stays where it was: the matrix moves nothing.
    expect(poses(0.5).shown).toBeCloseTo(0.5);
    expect(poses(0.5).matrix.equals(new Matrix4())).toBe(true);
    // It starts and ends gently: a quarter of the way, less than a quarter of it is gone.
    expect(1 - poses(0.25).shown).toBeLessThan(0.25);
    expect(poses(0.75).shown).toBeLessThan(0.25);
    // Once gone it still has its place, at full size, so it can come back from there.
    expect(poses(1).shown).toBe(0);
    expect(poses(1).matrix.determinant()).toBeCloseTo(1);
  });

  it("brings a thing back in at its station, at full size, more and more of it", () => {
    const back = MotionFile.parse({
      ...motion,
      steps: [
        { id: "out", do: "pass", thing: "pallets", to: "away", start: { first: true }, time: 1, by: "you" },
        { id: "in", do: "pass", thing: "pallets", to: "top", at: "Station 1", start: { after: "out" }, time: 1, by: "you" },
      ],
    });
    const poses = (t: number) => posesAt(cycleOf(back, boxes), t).get("pallets")!;
    const middle = (t: number) => new Vector3(1.5, 0.9, 0).applyMatrix4(poses(t).matrix).multiplyScalar(1000).toArray().map(Math.round);
    expect(poses(1.5).shown).toBeCloseTo(0.5);
    // Its middle is at the station as it shows up, and it stays there, whole, once in.
    expect(middle(1.5)).toEqual([1000, 900, 0]);
    expect(poses(1.5).matrix.determinant()).toBeCloseTo(1);
    expect(poses(2).shown).toBe(1);
    expect(middle(2)).toEqual([1000, 900, 0]);
  });

  it("moves a belt mounted on a lift with the lift, before the groups, so its drive pulley moves as its own group", () => {
    const mounted = mergeProposal(
      null,
      "p001",
      Proposal.parse({
        belts: [{ ...finding, id: "out", name: "Outfeed belt", parts: ["Cell/Belt:1", "Cell/Pulley:1"], direction: [0, -1, 0], surface: 268, on: "lift" }],
        groups: [
          { ...finding, id: "lift", name: "Outfeed lift", kind: "slide", parts: ["Cell/Carriage:1"], axis: [0, 0, 1], travel: 150, modelledAt: 150 },
          { ...finding, id: "drive", name: "Drive pulley", kind: "turn", parts: ["Cell/Pulley:1"], axis: [1, 0, 0], origin: [0, -388, 253], travel: 360, modelledAt: 0, on: "lift" },
        ],
        stations: [],
        cycle: [{ id: "lower", do: "move", group: "lift", to: 0, start: { first: true }, time: 1, why: "Brings the belt down" }],
      }),
    );
    expect([...movingParts(mounted)]).toEqual([
      ["out", ["Cell/Belt:1", "Cell/Pulley:1"]],
      ["lift", ["Cell/Carriage:1"]],
      ["drive", ["Cell/Pulley:1"]],
    ]);
    const poses = posesAt(cycleOf(mounted), 1);
    expect([...poses.keys()]).toEqual(["out", "lift", "drive"]);
    const down = new Vector3(0, 0, 0).applyMatrix4(poses.get("out")!.matrix).multiplyScalar(1000);
    expect(down.toArray().map(Math.round)).toEqual([0, 0, -150]);
    expect(poses.get("out")!.matrix.equals(poses.get("lift")!.matrix)).toBe(true);
  });

  it("shows every group that only moves in full", () => {
    for (const t of [1.5, 3.35, 3.7]) for (const { shown } of at(t).values()) expect(shown).toBe(1);
  });
});
