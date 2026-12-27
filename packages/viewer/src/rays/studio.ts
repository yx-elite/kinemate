import type { LitBy } from "../rays-view.ts";
import { float, length, mix, smoothstep, texture, uniform, uv } from "three/tsl";
import { Color, CylinderGeometry, type DataTexture, Mesh, MeshPhysicalNodeMaterial, type Object3D, PlaneGeometry, RectAreaLight, type UniformNode, Vector3 } from "three/webgpu";
import { clouds, tile } from "./noise.ts";

// A photo studio for the backgrounds with no place of their own: one sheet of paper that is floor and wall at once,
// a big soft lamp where the main light stands, and a smaller one across from it.

/** Where the paper starts to lose its light and shade, and where it is all background, in the machine's radiuses. */
const SWEEP = { from: 1.7, to: 6.5, wide: 60 };
/** The soft lamps: how far away they stand and how wide they are, in the machine's radiuses, for the usual softness of 4. */
const LAMP = { away: 4, wide: 2.2, least: 0.3, most: 5 };
/** The low stand under a machine in a photo of a room, in its radiuses. */
const STAND = { wide: 2.1, high: 0.05 };
/** Paper is never as white or as black as a screen. */
const PAPER = { least: 0.03, most: 0.86 };
/** How bright the rooms are that light the machine from all around, about. */
const ROOM_LIGHT = 1.5;

/** How much light falls on a floor under the lamps, as a share of what a white one gives back. */
const fallsOn = ({ sun, fill, reflections }: LitBy) => (sun.strength * Math.max(0, sun.from.z) + fill.strength * Math.max(0, fill.from.z)) / Math.PI + ROOM_LIGHT * reflections;

/** The machine's place: the middle of its floor, and how big it is, in metres. */
export type Ground = { middle: Vector3; radius: number };

const facing = (light: RectAreaLight, from: Vector3, to: Vector3) => {
  light.position.copy(from);
  light.lookAt(to);
  light.updateMatrixWorld();
  return light;
};

/** The lamps of the studio, as the Look page has them. `middle` is the machine's own middle. */
export function studioLamps({ sun, fill }: LitBy, middle: Vector3, radius: number): Object3D[] {
  const lamp = (from: Vector3, colour: Color, strength: number, wide: number) => {
    const away = LAMP.away * radius;
    // As bright on the machine as the sun of the shaded style, whatever its size.
    const light = new RectAreaLight(colour, (strength * away * away) / (wide * wide), wide, wide);
    return facing(light, middle.clone().addScaledVector(from, away), middle);
  };
  const wide = Math.min(LAMP.most, Math.max(LAMP.least, (LAMP.wide * sun.soft) / 4)) * radius;
  return [lamp(sun.from, sun.colour, sun.strength, wide), lamp(fill.from, new Color(0xffffff), fill.strength, LAMP.wide * radius)];
}

export function createStudio() {
  let grain: DataTexture | undefined;
  let made: { sheet: Mesh; colour: UniformNode<"vec3", Vector3>; glow: UniformNode<"vec3", Vector3>; from: UniformNode<"float", number>; to: UniformNode<"float", number>; rough: UniformNode<"float", number> } | undefined;

  async function build() {
    grain = await tile(512, (x, y) => [clouds(x, y, 3, 50), clouds(x, y, 9, 51, 6), 0]);
    const [colour, glow, from, to, rough] = [uniform(new Vector3()), uniform(new Vector3()), uniform(1), uniform(2), uniform(0.5)];
    const at = uv();
    const far = smoothstep(from, to, length(at));
    const seen = texture(grain, at.div(1.7));
    const material = new MeshPhysicalNodeMaterial();
    material.colorNode = colour.mul(seen.r.mul(0.04).add(0.97)).mul(float(1).sub(far));
    material.emissiveNode = glow.mul(far);
    material.roughnessNode = mix(rough.add(seen.g.mul(0.12)), float(1), far);
    // Far out nothing may shine, or the sheet would show where it ends.
    material.specularIntensityNode = float(1).sub(far);
    const sheet = new Mesh(new PlaneGeometry(1, 1), material);
    return { sheet, colour, glow, from, to, rough };
  }

  return {
    /**
     * The sheet under and behind the machine. It ends in the background's own light, `glow`, and is as pale as it
     * must be to give back that light under the lamps, so floor and wall are one colour and every shadow shows.
     */
    async sheet({ middle, radius }: Ground, glow: Color, lit: LitBy): Promise<Mesh> {
      made ??= await build();
      const { sheet, colour, from, to, rough } = made;
      colour.value.setFromColor(glow).divideScalar(fallsOn(lit)).clampScalar(PAPER.least, PAPER.most);
      made.glow.value.setFromColor(glow);
      from.value = SWEEP.from * radius;
      to.value = SWEEP.to * radius;
      rough.value = colour.value.y < 0.2 ? 0.26 : 0.42;
      const wide = SWEEP.wide * radius;
      sheet.geometry.dispose();
      sheet.geometry = new PlaneGeometry(wide, wide);
      const at = sheet.geometry.getAttribute("uv");
      for (let corner = 0; corner < at.count; corner++) at.setXY(corner, (at.getX(corner) - 0.5) * wide, (at.getY(corner) - 0.5) * wide);
      sheet.position.copy(middle);
      return sheet;
    },
    /** A low round stand, as a machine has at a fair, for a photo of a room: its floor is in the photo, not in the scene. */
    stand({ middle, radius }: Ground): CylinderGeometry {
      const high = STAND.high * radius;
      const shape = new CylinderGeometry(STAND.wide * radius, STAND.wide * radius, high, 160).rotateX(Math.PI / 2);
      shape.translate(middle.x, middle.y, middle.z - high / 2);
      return shape;
    },
    dispose() {
      made?.sheet.geometry.dispose();
      (made?.sheet.material as MeshPhysicalNodeMaterial | undefined)?.dispose();
      grain?.dispose();
      made = grain = undefined;
    },
  };
}
