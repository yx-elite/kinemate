import type { Group } from "@kinemate/schema";
import { Box3, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { aroundOf, arrowMeshes, movePath, thickOf } from "./move-arrow.ts";

const finding = { evidence: "Seen in the drawing", sure: "high" as const };
const gripper: Group = { ...finding, id: "gripper", name: "Gripper", kind: "slide", parts: ["gripper"], axis: [1, 0, 0], travel: 50, modelledAt: 0, on: "lift" };

describe("the move arrow's path", () => {
  it("goes along the group's own axis, from its middle as drawn", () => {
    const path = movePath(gripper, new Vector3(100, 0, 500), 0, 50);
    expect(path.map((point) => point.toArray())).toEqual([
      [0.1, 0, 0.5],
      [0.15, 0, 0.5],
    ]);
  });

  it("stands where the group it is mounted on has it, such as on a lift that is up", () => {
    const up = new Matrix4().makeTranslation(0, 0, 0.2);
    const path = movePath(gripper, new Vector3(100, 0, 500), 0, 50, up);
    expect(path.map((point) => point.toArray().map((value) => Number(value.toFixed(6))))).toEqual([
      [0.1, 0, 0.7],
      [0.15, 0, 0.7],
    ]);
  });

  it("goes round a turn about its own middle, such as a table turned by hand, as far out as it is wide", () => {
    const table: Group = { ...finding, id: "table", name: "Table", kind: "turn", parts: ["table"], axis: [0, 0, 1], origin: [100, 0, 500], travel: 90, modelledAt: 0 };
    expect(movePath(table, new Vector3(100, 0, 500), 0, 90)).toEqual([]);
    const path = movePath(table, new Vector3(100, 0, 500), 0, 90, undefined, 200);
    const far = (point: Vector3) => Number(Math.hypot(point.x - 0.1, point.y).toFixed(6));
    expect(path.length).toBeGreaterThan(2);
    expect(path.every((point) => far(point) === 0.2 && Number(point.z.toFixed(6)) === 0.5)).toBe(true);
    expect(path.at(-1)!.toArray().map((value) => Number(value.toFixed(6)) + 0)).toEqual([0.1, 0.2, 0.5]);
    // A pivot rounded to 0.1 mm leaves the middle a hair off the axis: it still goes round as far out.
    const rounded = movePath({ ...table, origin: [100.04, 0, 500] }, new Vector3(100, 0, 500), 0, 90, undefined, 200);
    expect(far(rounded.at(-1)!)).toBeCloseTo(0.2, 3);
  });

  it("ends a glow at its arrow's tip, also on a move so short that its arrow grows to show its way", () => {
    const short = [new Vector3(), new Vector3(0.001, 0, 0)];
    const material = new MeshBasicMaterial();
    const tip = (meshes: ReturnType<typeof arrowMeshes>) => meshes.reduce((box, mesh) => box.expandByObject(mesh), new Box3()).max.x;
    const arrow = tip(arrowMeshes(short, 0.01, material));
    expect(arrow).toBeGreaterThan(0.001);
    expect(tip(arrowMeshes(short, 0.02, material, 0.01))).toBeCloseTo(arrow, 9);
  });
});

describe("how thick a move's arrow is", () => {
  const box = (low: [number, number, number], high: [number, number, number]) => [low, high] as [typeof low, typeof high];
  const turn = (origin: [number, number, number]): Group => ({ ...finding, id: "turn", name: "Turn", kind: "turn", parts: ["turn"], axis: [0, 0, 1], origin, travel: 90, modelledAt: 0 });
  /** What suits a camera 2 m away: 6 mm. */
  const suits = 0.006;

  it("stays as suits the camera for a big arm or table, at any distance it fits", () => {
    expect(thickOf(turn([0, 0, 0]), new Vector3(300, 0, 0), box([0, -50, -50], [600, 50, 50]), 2)).toBeCloseTo(suits, 9);
    expect(thickOf(turn([0, 0, 0]), new Vector3(0, 0, 0), box([-170, -170, 0], [170, 170, 10]), 2)).toBeCloseTo(suits, 9);
  });

  it("fits a small part that turns: a lid about its edge, and a gripper about its own middle", () => {
    // 70 mm across: 4% of it.
    const lid = thickOf(turn([0, 0, 0]), new Vector3(35, 0, 0), box([0, 0, 0], [70, 0, 0]), 2);
    expect(lid).toBeCloseTo(0.0028, 9);
    const gripper = thickOf(turn([0, 0, 0]), new Vector3(0, 0, 0), box([-30, -40, -5], [30, 40, 5]), 2);
    expect(gripper).toBeCloseTo(0.004, 9);
    // A small part far out on its turn is still small.
    expect(thickOf(turn([-900, 0, 0]), new Vector3(35, 0, 0), box([0, 0, 0], [70, 0, 0]), 2)).toBeCloseTo(lid, 9);
  });

  it("fits a small part that slides, and stays for a big one", () => {
    expect(thickOf(gripper, new Vector3(35, 0, 0), box([0, 0, 0], [70, 0, 0]), 2)).toBeCloseTo(0.0028, 9);
    expect(thickOf(gripper, new Vector3(200, 0, 0), box([0, 0, 0], [400, 0, 0]), 2)).toBeCloseTo(suits, 9);
  });

  it("is never too thin to see, and as thick as suits the camera from close by", () => {
    const tiny = box([0, 0, 0], [5, 0, 0]);
    expect(thickOf(gripper, new Vector3(2.5, 0, 0), tiny, 2)).toBeCloseTo(suits * 0.4, 9);
    expect(thickOf(turn([0, 0, 0]), new Vector3(35, 0, 0), box([0, 0, 0], [70, 0, 0]), 0.2)).toBeCloseTo(0.0006, 9);
  });

  it("goes round a lever held near its middle at the lever's reach, and an arm held at its end at its middle", () => {
    const lever = box([-80, -10, 0], [120, 10, 10]);
    const far = (group: Group, middle: Vector3, drawn: typeof lever) => movePath(group, middle, 0, 90, undefined, aroundOf(group, drawn))[0]!.length() * 1000;
    expect(far(turn([0, 0, 0]), new Vector3(20, 0, 0), lever)).toBeCloseTo(Math.hypot(200, 20) / 2, 6);
    expect(far(turn([0, 0, 0]), new Vector3(100, 0, 0), box([0, -10, 0], [200, 10, 10]))).toBeCloseTo(100, 6);
  });
});
