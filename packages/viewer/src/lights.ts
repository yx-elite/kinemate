import { stageLights } from "@kinemate/design/tokens";
import type { Lit } from "@kinemate/schema";
import { type DirectionalLight, HemisphereLight, type PMREMGenerator, type Texture, Vector3 } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// The light a machine stands in, the same on every stage: the plain room it reflects, the sky, the sun and the fill light.

/** The sky's light, which is stronger where there is no room to reflect, and gives the light that one would have. */
const SKY = { strength: 0.45, alone: 2 };
/** How high the fill light stands. It is across from the sun, lower. */
const FILL_HEIGHT = 0.36;

/** The plain studio as light from all around, made on the graphics chip. */
export function studioRoom(maker: PMREMGenerator): Texture {
  const room = new RoomEnvironment();
  const { texture } = maker.fromScene(room, 0.04);
  room.dispose();
  return texture;
}

/** The light of the sky, with Z up. `alone` when nothing gives the light of a room. */
export function createSky(alone = false): HemisphereLight {
  const sky = new HemisphereLight(stageLights.sky, stageLights.ground, alone ? SKY.alone : SKY.strength);
  sky.position.set(0, 0, 1);
  return sky;
}

/** Turns `sun` and `fill` into the directions, from the machine, in which those two stand for `light`. */
export function aimLights({ sunDirection, sunHeight }: Pick<Lit, "sunDirection" | "sunHeight">, sun: Vector3, fill: Vector3) {
  const around = (sunDirection * Math.PI) / 180;
  const up = (sunHeight * Math.PI) / 180;
  sun.set(Math.cos(around) * Math.cos(up), Math.sin(around) * Math.cos(up), Math.sin(up));
  fill.set(-sun.x, -sun.y, FILL_HEIGHT).normalize();
}

/** Stands `sun` away from a machine with this `centre` and `radius`, in the direction `from`, with a shadow that holds all of it. */
export function standSun({ position, target, shadow }: DirectionalLight, centre: Vector3, radius: number, from: Vector3) {
  position.copy(centre).addScaledVector(from, radius * 3);
  target.position.copy(centre);
  Object.assign(shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.1, far: radius * 6 });
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -0.0004;
  shadow.normalBias = radius * 0.001;
}

/** Stands the fill light away from that machine, in the direction `from`. It has no shadow. */
export function standFill({ position }: DirectionalLight, centre: Vector3, radius: number, from: Vector3) {
  position.copy(centre).addScaledVector(from, radius * 2);
}
