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

  it("ends a glow at its arrow's tip, also on a move so short that its arrow grows to show its way", () => {
    const short = [new Vector3(), new Vector3(0.001, 0, 0)];
    const material = new MeshBasicMaterial();
    const tip = (meshes: ReturnType<typeof arrowMeshes>) => meshes.reduce((box, mesh) => box.expandByObject(mesh), new Box3()).max.x;
    const arrow = tip(arrowMeshes(short, 0.01, material));
    expect(arrow).toBeGreaterThan(0.001);
    expect(tip(arrowMeshes(short, 0.02, material, 0.01))).toBeCloseTo(arrow, 9);
  });
});
