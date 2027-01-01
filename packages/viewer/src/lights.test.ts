import { litBy } from "@kinemate/schema";
import { DirectionalLight, Mesh, Vector3 } from "three";
import { expect, it } from "vitest";
import { createFloorGrid, layFloor } from "./floor-grid.ts";
import { aimLights, createSky, standFill, standSun } from "./lights.ts";

// A machine 4 m across, off the origin, as the stages stand their lights and floor round it. The numbers were set by eye: a
// change of one changes how every machine looks.
const centre = new Vector3(1, 2, 3);
const radius = 2;

it("stands the sun and the fill light across from each other, and the shadow holds the whole machine", () => {
  const [sunFrom, fillFrom] = [new Vector3(), new Vector3()];
  aimLights({ ...litBy(), sunDirection: 90, sunHeight: 30 }, sunFrom, fillFrom);
  const [sun, fill] = [new DirectionalLight(), new DirectionalLight()];
  standSun(sun, centre, radius, sunFrom);
  standFill(fill, centre, radius, fillFrom);

  // Six metres away, 30 degrees up.
  for (const [axis, at] of Object.entries({ x: 1, y: 2 + 6 * Math.cos(Math.PI / 6), z: 6 })) expect(sun.position[axis as "x"]).toBeCloseTo(at, 10);
  expect(sun.target.position).toEqual(centre);
  expect(sun.shadow.camera).toMatchObject({ left: -2, right: 2, top: 2, bottom: -2, near: 0.2, far: 12 });
  expect(sun.shadow).toMatchObject({ bias: -0.0004, normalBias: 0.002 });
  // Four metres away on the other side, lower.
  const away = fill.position.clone().sub(centre);
  expect(away.length()).toBeCloseTo(4, 10);
  expect(away.y / away.z).toBeCloseTo(-Math.cos(Math.PI / 6) / 0.36, 10);
});

it("has the sky give the light of the room where there is none", () => {
  expect([createSky().intensity, createSky(true).intensity]).toEqual([0.45, 2]);
  expect(createSky().position).toEqual(new Vector3(0, 0, 1));
});

it("lays the grid on the shadow, both just under the machine's feet", () => {
  const [shadow, grid] = [new Mesh(), createFloorGrid(false)];
  layFloor(shadow, grid, centre, radius, 0);
  expect(shadow.position.toArray()).toEqual([1, 2, -0.002]);
  expect(shadow.scale.x).toBe(16);
  expect(grid.mesh.position.toArray()).toEqual([1, 2, -0.001]);
  grid.dispose();
});
