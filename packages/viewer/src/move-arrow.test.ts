import type { Group } from "@kinemate/schema";
import { Box3, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { arrowMeshes, movePath } from "./move-arrow.ts";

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
