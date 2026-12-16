import { Matrix4, Ray, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createCut, cutAlong, cutFacing, flipped, sameCut } from "./cut.ts";

const degrees = (angle: number) => (angle * Math.PI) / 180;
/** Whether the cut keeps `point`, by the plane the materials are clipped by: three.js clips what lies behind it. */
const keeps = (cut: ReturnType<typeof createCut>, point: Vector3) => cut.planes[0]!.distanceToPoint(point) >= 0;

describe("cutAlong", () => {
  it("cuts square to an axis of the drawing along a face that leans a little from it, on a tenth of a millimetre", () => {
    const leaning = new Vector3(Math.cos(degrees(3)), Math.sin(degrees(3)), 0);
    const cut = cutAlong(new Vector3(0.12345, 0.2, 0), leaning, new Matrix4());
    expect(cut.normal).toEqual([1, 0, 0]);
    expect(cut.at).toBeCloseTo(0.1235, 9);
  });

  it("keeps a slanted face's own lean, one unit long", () => {
    const cut = cutAlong(new Vector3(), new Vector3(1, 1, 0), new Matrix4());
    expect(cut.normal[0]).toBeCloseTo(Math.SQRT1_2, 9);
    expect(cut.normal[1]).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it("works in the machine's own frame, wherever the machine stands in the scene", () => {
    // The machine stood up from Y up, and moved: its drawing's +Y points up the scene's +Z.
    const machine = new Matrix4().makeRotationX(Math.PI / 2).setPosition(1, 2, 3);
    const cut = cutAlong(new Vector3(1, 2, 3.5), new Vector3(0, 0, 1), machine);
    expect(cut.normal.map((part) => part + 0)).toEqual([0, 1, 0]);
    expect(cut.at).toBeCloseTo(0.5, 9);
  });
});

describe("cutFacing", () => {
  it("cuts through the middle, square to the axis a view looks from, and only when it looks along one", () => {
    expect(cutFacing(new Vector3(0, -0.2, 0), [0, -1, 0])).toEqual({ normal: [0, -1, 0], at: 0.2 });
    expect(cutFacing(new Vector3(), [1, 0, 1]).normal[0]).toBeCloseTo(Math.SQRT1_2, 9);
  });
});

describe("flipped and sameCut", () => {
  it("flips a cut to keep the other side of the same plane, and twice back to itself", () => {
    const cut = { normal: [0, 0, 1] as [number, number, number], at: 0.25 };
    expect(flipped(cut)).toEqual({ normal: [0, 0, -1], at: -0.25 });
    expect(flipped({ normal: [1, 0, 0], at: 0 })).toEqual({ normal: [-1, 0, 0], at: 0 });
    expect(sameCut(flipped(flipped(cut)), cut)).toBe(true);
    expect(sameCut(flipped(cut), cut)).toBe(false);
    expect(sameCut(null, null)).toBe(true);
    expect(sameCut(cut, null)).toBe(false);
  });
});

describe("createCut", () => {
  it("clips away what stands on the side the normal points to, only while there is a cut", () => {
    const cut = createCut();
    expect(cut.planes).toEqual([]);
    cut.show({ normal: [0, 0, 1], at: 0.5 });
    cut.place(new Matrix4(), new Vector3(0, 0, 0.2));
    expect(keeps(cut, new Vector3(0, 0, 0.4))).toBe(true);
    expect(keeps(cut, new Vector3(0, 0, 0.6))).toBe(false);
    // A face on the cut stays, also when the model file put it a hair past it.
    expect(keeps(cut, new Vector3(0, 0, 0.50003))).toBe(true);
    expect(keeps(cut, new Vector3(0, 0, 0.5001))).toBe(false);
    // The handle shows only while it is gripped: on the plane, over the machine's middle.
    expect(cut.handle.visible).toBe(false);
    cut.grip(true);
    expect(cut.handle.visible).toBe(true);
    expect(cut.handle.position.toArray()).toEqual([0, 0, 0.5]);
    cut.show(flipped(cut.cut!));
    cut.place(new Matrix4(), new Vector3());
    expect(keeps(cut, new Vector3(0, 0, 0.6))).toBe(true);
    cut.show(null);
    expect(cut.planes).toEqual([]);
    expect(cut.handle.visible).toBe(false);
    cut.dispose();
  });

  it("places the plane in the scene by the machine's frame", () => {
    const cut = createCut();
    cut.show({ normal: [1, 0, 0], at: 0.1 });
    cut.place(new Matrix4().makeTranslation(2, 0, 0), new Vector3(2, 0, 0));
    expect(keeps(cut, new Vector3(2.05, 0, 0))).toBe(true);
    expect(keeps(cut, new Vector3(2.15, 0, 0))).toBe(false);
    cut.dispose();
  });

  it("follows a drag along its normal, and moves the cut on a tenth of a millimetre", () => {
    const cut = createCut();
    cut.show({ normal: [0, 0, 1], at: 0 });
    cut.place(new Matrix4(), new Vector3());
    // A ray from the side, passing the line through the middle 0.3 up.
    expect(cut.along(new Ray(new Vector3(-1, 0, 0.3), new Vector3(1, 0, 0)), new Vector3())).toBeCloseTo(0.3, 9);
    // Looking straight down the line, a drag can't say how far.
    expect(cut.along(new Ray(new Vector3(0, 0, 2), new Vector3(0, 0, -1)), new Vector3())).toBeNull();
    expect(cut.moved(cut.cut!, 0.12344).at).toBeCloseTo(0.1234, 9);
    cut.dispose();
  });
});
