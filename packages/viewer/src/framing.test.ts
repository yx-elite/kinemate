import { Vector3 } from "three";
import { expect, test } from "vitest";
import { fit, seenFrom } from "./framing.ts";

const BACK = new Vector3(2250, 1580, 3100).normalize();
const [TAN_ACROSS, TAN_UP] = [0.42, 0.28];

/** The corners of `parts` part boxes spread through a long machine, the same ones on every run. */
function machine(parts: number): Vector3[] {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length: parts * 8 }, () => new Vector3(random() * 12, random() * 2, random() * 3));
}

/** Where each corner shows in the framed view, across and up, with 1 at the edge of the view. */
function shown(corners: Vector3[], centre: Vector3, { distance, shift }: ReturnType<typeof fit>) {
  const { right, up } = seenFrom([], centre, BACK);
  const camera = centre.clone().add(shift).addScaledVector(BACK, distance);
  return corners.map((corner) => {
    const from = corner.clone().sub(camera);
    const depth = -from.dot(BACK);
    return [from.dot(right) / depth / TAN_ACROSS, from.dot(up) / depth / TAN_UP];
  });
}

test("every corner of the model shows, the picture is centred, and it fills the view one way", () => {
  const corners = machine(500);
  const centre = new Vector3(6, 1, 1.5);
  const places = shown(corners, centre, fit(seenFrom(corners, centre, BACK), TAN_ACROSS, TAN_UP));
  const reach = [0, 1].map((axis) => ({ most: Math.max(...places.map((place) => place[axis]!)), least: Math.min(...places.map((place) => place[axis]!)) }));
  for (const { most, least } of reach) {
    expect(most).toBeLessThanOrEqual(1 + 1e-9);
    expect(most + least).toBeCloseTo(0, 9);
  }
  expect(Math.max(...reach.map(({ most }) => most))).toBeCloseTo(1, 9);
});

test("a machine of 9,292 parts is framed from a few corners, so the view can follow a card on every frame", () => {
  const { wide, high } = seenFrom(machine(9292), new Vector3(6, 1, 1.5), BACK);
  expect(wide.length + high.length).toBeLessThan(400);
});

test("a model with no size, or flat as a sheet, is still framed", () => {
  const centre = new Vector3(1, 1, 1);
  expect(seenFrom([centre.clone(), centre.clone(), centre.clone()], centre, BACK).wide.length).toBeLessThanOrEqual(3);
  const sheet = [0, 1, 2, 3].map((along) => new Vector3(along, 0, 0));
  const { distance } = fit(seenFrom(sheet, new Vector3(1.5, 0, 0), BACK), TAN_ACROSS, TAN_UP);
  expect(distance).toBeGreaterThan(0);
});
