import type { Finish } from "@kinemate/schema";
import { Color, type DataTexture, DoubleSide, type Material, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters, type MeshStandardMaterial, Vector2 } from "three";
import { clouds, relief, smooth, tile, value } from "./noise.ts";

// What the parts of a machine are made of, as a camera sees it up close: the grain of brushed metal, the fine
// ripple of powder coat, the fibres of cardboard, and the faint marks that hands and dust leave on all of them.
// Each is a small picture that repeats, laid on the parts in metres (`shape.ts`).

/** `picture` laid so that one of it is `wide` metres, and `high` metres if that is not the same. */
const laid = (picture: DataTexture, wide: number, high = wide) => {
  picture.repeat.set(1 / wide, 1 / high);
  return picture;
};

/** Checker plate, as the other styles draw it (`finish-shaders.ts`): raised diamonds, every other one turned the other way, `apart` metres on. */
const PLATE = { apart: 0.032 * Math.SQRT2, long: 0.028, wide: 0.01, high: 0.0012, steep: 0.6 };
/** How high the plate is at `x`, `y` of a tile with one diamond in its middle and a quarter of the other in each corner. */
function plateAt(x: number, y: number) {
  const diamond = (across: number, up: number, turn: 1 | -1) => {
    const [dx, dy] = [(across - Math.round(across)) * PLATE.apart, (up - Math.round(up)) * PLATE.apart];
    const [along, aside] = [(dx + dy * turn) / Math.SQRT2, (dy - dx * turn) / Math.SQRT2];
    // Two arcs that meet in a point at both ends.
    return 1 - Math.abs(aside) / (PLATE.wide / 2) - (along / (PLATE.long / 2)) ** 2;
  };
  return PLATE.high * smooth(0, 0.55, Math.max(diamond(x, y, 1), diamond(x - 0.5, y - 0.5, -1)));
}

async function createTiles() {
  /** Marks of hands, cloths and dust, in the green of a picture that roughness is multiplied by. */
  const worn = (least: number, scratched: number) => (x: number, y: number) => {
    const cloudy = clouds(x, y, 3, 60) * 0.6 + clouds(y, x, 7, 71, 5) * 0.4;
    const fine = smooth(0.8, 0.97, value(x * 9, y * 420, 9, 420, 80)) * smooth(0.5, 0.75, clouds(x, y, 5, 90, 4));
    return [1, least + (1 - least) * cloudy + fine * scratched, 1] as const;
  };
  const strand = (x: number, y: number) => value(x * 3, y * 256, 3, 256, 1) * 0.5 + value(x * 9, y * 512, 9, 512, 2) * 0.35 + value(x * 2, y * 60, 2, 60, 3) * 0.15;
  return {
    brushed: laid(await tile(1024, (x, y) => [1, 0.62 + 0.28 * strand(x, y) + 0.22 * (clouds(x, y, 3, 20) - 0.5) + 0.05, 1]), 0.42, 0.3),
    brushes: laid(await relief(1024, 0.3, 0.05, (x, y) => strand(x, y) * 1.1e-5), 0.42, 0.3),
    handled: laid(await tile(1024, worn(0.68, 0.18)), 0.9),
    /** Powder coat runs a little as it melts, like the skin of an orange. */
    peel: laid(await relief(512, 0.11, 0.05, (x, y) => (value(x * 34, y * 34, 34, 34, 5) * 0.7 + value(x * 71, y * 71, 71, 71, 6) * 0.3) * 2.6e-5), 0.11),
    grain: laid(await relief(512, 0.06, 0.1, (x, y) => (value(x * 90, y * 90, 90, 90, 7) + value(x * 180, y * 180, 180, 180, 8) * 0.5) * 1.6e-5), 0.06),
    /** Subtle tonal variation, that a colour is multiplied by. */
    faded: laid(await tile(512, (x, y) => {
      const dust = 0.97 + 0.03 * clouds(x, y, 3, 31);
      return [dust, dust, dust];
    }), 1.3),
    card: laid(await tile(1024, (x, y) => {
      const fibre = value(x * 340, y * 120, 340, 120, 11) * 0.5 + value(x * 90, y * 500, 90, 500, 12) * 0.5;
      const flute = 0.5 + 0.5 * Math.cos(y * Math.PI * 2 * 64);
      const tone = 0.8 + 0.09 * fibre + 0.025 * flute + 0.09 * clouds(x, y, 3, 13) - 0.12 * smooth(0.86, 1, value(x * 260, y * 260, 260, 260, 14));
      return [tone, tone * (0.985 + 0.015 * fibre), tone * (0.96 + 0.04 * fibre)];
    }), 0.45),
    /** The waves inside the board show through its skin. */
    flutes: laid(await relief(1024, 0.45, 0.08, (x, y) => Math.cos(y * Math.PI * 2 * 64) * 2.2e-5 + clouds(x, y, 5, 15, 6) * 5e-4), 0.45),
    plate: laid(await relief(512, PLATE.apart, PLATE.steep, plateAt), PLATE.apart),
    /** Film is wound on in bands, and creases where it is pulled. */
    creased: laid(await relief(512, 0.5, 0.5, (x, y) => clouds(x, y, 3, 21, 4) * 0.012 + value(x * 2, (y + x * 0.25) * 24, 2, 24, 22) * 0.004), 0.5),
    wood: laid(await tile(1024, (x, y) => {
      const bend = clouds(x, y, 2, 16, 4) * 0.35;
      const ring = value(x * 2, (y + bend * 0.2) * 26, 2, 26, 17) * 0.55 + value(x * 5, (y + bend * 0.1) * 90, 5, 90, 18) * 0.45;
      const tone = 0.62 + 0.38 * ring - 0.18 * smooth(0.8, 1, value(x * 30, y * 420, 30, 420, 19));
      return [tone, tone * (0.88 + 0.12 * ring), tone * (0.74 + 0.26 * ring)];
    }), 0.8, 0.4),
  };
}

/** A light beam: how bright it is, and how much it hides of what is behind it. */
const BEAM = { glow: 3, cover: 0.12 };

/** Cardboard and raw wood have no finish of their own in a CAD file. Their colour says it. */
export const boardLike = ({ r, g, b }: Color) => g > 0.45 * r && g < 0.9 * r && b > 0.12 * r && b < 0.66 * r && r > 0.12;

export function createSkins() {
  let made: Awaited<ReturnType<typeof createTiles>> | undefined;
  const near = (one: number) => new Vector2(one, one);

  /** How `finish` in `colour` meets light. */
  function skin(finish: Finish | undefined, { color, roughness, metalness }: MeshStandardMaterial, timber: boolean): MeshPhysicalMaterialParameters {
    const { brushed, brushes, handled, peel, grain, faded, card, flutes, wood, plate } = made!;
    // A map only ever takes some away, so what it multiplies starts a little higher.
    const rough = Math.min(1, roughness * 1.2);
    // A screen's grey is far darker than bare metal, which gives back most of the light that falls on it.
    const bare = () => new Color(...(color.toArray().map((one) => one ** 0.66) as [number, number, number]));
    if (finish === "checker-plate") return { color: bare(), metalness: 1, roughness: Math.max(0.34, roughness), roughnessMap: handled, normalMap: plate, normalScale: near(PLATE.steep) };
    if (finish === "polished") return { color: bare(), metalness: 1, roughness: 0.14, roughnessMap: handled };
    if (metalness > 0.55) return { color: bare(), metalness: 1, roughness: roughness, roughnessMap: brushed, normalMap: brushes, normalScale: near(0.05), anisotropy: 0.55, anisotropyRotation: Math.PI / 2 };
    if (finish === "rubber" || roughness > 0.8) return { metalness: 0, roughness: 0.95, roughnessMap: handled, normalMap: grain, normalScale: near(0.1), map: faded };
    if (finish !== "plastic" && boardLike(color) && timber) return { metalness: 0, roughness: 0.82, map: wood, normalMap: grain, normalScale: near(0.06), specularIntensity: 0.6 };
    if (finish !== "plastic" && boardLike(color)) return { metalness: 0, roughness: 0.92, map: card, normalMap: flutes, normalScale: near(0.08), specularIntensity: 0.5 };
    if (finish === "plastic") return { metalness: 0, roughness: rough, roughnessMap: handled, normalMap: grain, normalScale: near(0.05), map: faded };
    return { metalness: 0, roughness: Math.max(0.55, rough), roughnessMap: handled, map: faded, normalMap: peel, normalScale: near(0.05) };
  }

  return {
    /** Makes the pictures that every skin needs, once. */
    async ready() {
      made ??= await createTiles();
    },
    /** `own` as light meets it, of wood if it is brown and `timber` says so, and of cardboard if it is any other brown part. */
    of(own: MeshStandardMaterial, timber: boolean): Material {
      const { color, map, alphaMap, alphaTest, vertexColors, side, clippingPlanes, transparent } = own;
      const finish = own.userData.finish as Finish | undefined;
      const fade = (own.userData.kmFade as { value: number } | undefined)?.value;
      const opaque = own.userData.kmOpaque === true;
      // A beam shows its own light, and what stands behind it.
      if (finish === "light-beam") return new MeshPhysicalMaterial({ color: 0, specularIntensity: 0, emissive: color, emissiveIntensity: BEAM.glow, transparent: true, opacity: BEAM.cover * (fade ?? 1), side: DoubleSide });
      const fading = fade !== undefined && fade < 0.99;
      if (transparent && !(opaque && fade !== undefined)) {
        // The stretch film round a load, which only the hall has: thin, shiny and a little milky.
        if (!finish) return new MeshPhysicalMaterial({ color, roughness: 0.22, transparent: true, opacity: own.opacity * (fade ?? 1), normalMap: made!.creased, normalScale: near(0.5), side: DoubleSide });
        return new MeshPhysicalMaterial({ color: new Color(1, 1, 1).lerp(color, 0.35), transmission: 1, roughness: 0.02, thickness: 0, ior: 1.5, side: DoubleSide });
      }
      const shown = clippingPlanes ? DoubleSide : side;
      const fadeProps = fading ? { transparent: true, opacity: fade, side: DoubleSide } : { side: shown };
      // What brings a picture of its own, such as the slots of a rack, lies on it another way than our tiles do.
      if (map || alphaMap || vertexColors) return new MeshPhysicalMaterial({ color, map, alphaMap, alphaTest, vertexColors, roughness: own.roughness, metalness: own.metalness > 0.55 ? 1 : own.metalness * 0.3, ...fadeProps });
      return new MeshPhysicalMaterial({ color, ...skin(finish, own, timber), ...fadeProps });
    },
    dispose() {
      for (const picture of Object.values(made ?? {})) picture.dispose();
      made = undefined;
    },
  };
}
