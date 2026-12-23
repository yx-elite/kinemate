import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { betweenFrames, FILM_SHAPE, filmFrame, type Frame, frameToward, inBoxOf, pictureBeside, viewOffset } from "./picture-frame.ts";

const BOX = { width: 1378, height: 880 };

describe("filmFrame", () => {
  it("fills the height between the cards when that is what binds", () => {
    const frame = filmFrame(BOX, { left: 60, right: 344, top: 60, bottom: 338 })!;
    expect(frame.height).toBe(482);
    expect(frame.top).toBe(60);
    expect(frame.width / frame.height).toBeCloseTo(FILM_SHAPE, 2);
    // As much room on its left as on its right.
    expect(Math.abs(frame.left - 60 - (BOX.width - 344 - frame.left - frame.width))).toBeLessThanOrEqual(1);
  });

  it("fills the width when that is what binds, in the middle of the height", () => {
    const frame = filmFrame(BOX, { left: 300, right: 344, top: 60, bottom: 100 })!;
    expect(frame).toEqual({ left: 300, top: 214, width: 734, height: 413 });
  });

  it("stands on whole pixels", () => {
    for (let right = 300; right < 340; right++) for (const side of Object.values(filmFrame(BOX, { left: 61, right, top: 57, bottom: 335 })!)) expect(side % 1).toBe(0);
  });

  it("is none when the cards leave no room", () => expect(filmFrame({ width: 300, height: 400 }, { left: 200, right: 100, top: 0, bottom: 0 })).toBeNull());
});

/** Where a point `x` to the right, `y` up and 10 in front of a camera falls in the box, in pixels, when its whole picture is `picture`. */
function seen(picture: Frame, x: number, y: number, box = BOX) {
  const camera = new PerspectiveCamera(35, 1, 0.1, 100);
  camera.setViewOffset(...viewOffset(picture, box));
  camera.updateMatrixWorld();
  const at = new Vector3(x, y, -10).project(camera);
  return { x: ((at.x + 1) / 2) * box.width, y: ((1 - at.y) / 2) * box.height };
}

describe("viewOffset", () => {
  const high = 10 * Math.tan((17.5 * Math.PI) / 180);

  it("shows in the frame exactly what a whole picture of its size shows", () => {
    const frame = { left: 119, top: 60, width: 857, height: 482 };
    for (const [x, y] of [[0, 0], [1.3, -0.7], [-2, 1.9]] as const) {
      const [inBox, alone] = [seen(frame, x, y), seen({ left: 0, top: 0, width: 857, height: 482 }, x, y, { width: 857, height: 482 })];
      expect(inBox.x - 119).toBeCloseTo(alone.x, 6);
      expect(inBox.y - 60).toBeCloseTo(alone.y, 6);
    }
  });

  it("puts the edges of what the camera sees on the frame's edges, and goes on past them", () => {
    const frame = { left: 119, top: 60, width: 857, height: 482 };
    expect(seen(frame, 0, high).y).toBeCloseTo(60, 6);
    expect(seen(frame, 0, -high).y).toBeCloseTo(542, 6);
    expect(seen(frame, 0, high * 1.2).y).toBeLessThan(60);
  });

  it("puts the middle of the view in the middle of the free part beside cards", () => {
    const at = seen(pictureBeside(BOX, { left: 300, right: 344, bottom: 276 }), 0, 0);
    expect(at.x).toBeCloseTo((300 + (BOX.width - 344)) / 2, 6);
    expect(at.y).toBeCloseTo((BOX.height - 276) / 2, 6);
  });
});

it("goes from one rectangle to another", () => {
  const [from, to] = [{ left: 0, top: 0, width: 100, height: 50 }, { left: 10, top: 20, width: 200, height: 150 }];
  expect(betweenFrames(from, to, 0)).toEqual(from);
  expect(betweenFrames(from, to, 0.5)).toEqual({ left: 5, top: 10, width: 150, height: 100 });
  let now = from;
  for (let frame = 0; frame < 60; frame++) now = frameToward(now, to, 1 / 60);
  expect(now).toEqual(to);
});

describe("inBoxOf", () => {
  it("keeps a picture as big for its box, and at the same place in it, when the box changes size", () => {
    const [from, to] = [{ width: 1000, height: 500 }, { width: 3000, height: 1000 }];
    expect(inBoxOf({ left: 300, top: 50, width: 400, height: 225 }, from, to)).toEqual({ left: 1100, top: 100, width: 800, height: 450 });
  });
});
