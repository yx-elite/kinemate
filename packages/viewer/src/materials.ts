import { stageMaterials } from "@kinemate/design/tokens";
import type { Finish, MaterialChoice } from "@kinemate/schema";
import { Color } from "three";

// Materials. A STEP file gives each part a colour and nothing else, so every part comes in as plain
// paint. The colour is still a good clue to what the part is made of: machine builders leave bare
// metal grey, make plastic black or white, and colour what is painted. Someone can choose another.

/**
 * How a part is drawn: its finish, the colour it is drawn in when that is not its CAD colour, how
 * metal it is (0 to 1), and how rough, from mirror (0) to matt (1).
 */
export type Look = { finish: Finish; colour?: string; metal: number; rough: number };

/**
 * How each finish is drawn when someone chooses it. Paint and plastic keep the part's colour. Glass,
 * checker plate and a light beam are drawn in a way of their own too (`finish-shaders.ts`).
 */
export const FINISHES: Record<Finish, Omit<Look, "finish">> = {
  aluminium: { colour: stageMaterials.aluminium, metal: 0.85, rough: 0.38 },
  steel: { colour: stageMaterials.steel, metal: 0.9, rough: 0.3 },
  polished: { colour: stageMaterials.polished, metal: 1, rough: 0.1 },
  paint: { metal: 0.2, rough: 0.5 },
  plastic: { metal: 0, rough: 0.5 },
  rubber: { colour: stageMaterials.rubber, metal: 0, rough: 0.85 },
  glass: { colour: stageMaterials.glass, metal: 0, rough: 0.05 },
  "checker-plate": { colour: stageMaterials.aluminiumLight, metal: 0.85, rough: 0.34 },
  "light-beam": { colour: stageMaterials.beam, metal: 0, rough: 1 },
};

/**
 * How far apart a grey's red, green and blue may be on screen, 0 to 1: closer is a grey, further is
 * paint. Measured on screen colours, not as saturation, which near white or black calls the faintest
 * tint a full colour.
 */
const GREY_BELOW = 0.08;
/** The lightness, in linear light, below which a grey is black plastic. About 38% grey on screen. */
const BLACK_BELOW = 0.12;
/** The lightness, in linear light, above which a grey is white plastic. About 95% grey on screen, matching colourName's "White". */
const WHITE_ABOVE = 0.88;
/** The lightness, in linear light, above which bare aluminium takes the light shade. */
const LIGHT_METAL_ABOVE = 0.7;
/** How much a CAD colour may let through, 0 to 1, and still be solid. A STEP file can make a colour see-through. */
const SOLID_ABOVE = 0.95;

/**
 * How a part of CAD colour `colour` is drawn when nobody chose, in linear light as three.js holds
 * colours. `opacity` is how much of what is behind it the colour hides, 0 to 1. A see-through colour
 * is glass: clear glass when it is a grey, else glass of that colour. A grey is bare aluminium, in
 * one of two shades so it reflects the room like metal; a very dark grey is black plastic and a very
 * light one white plastic. A real colour is paint: red a little metallic, as powder coat, yellow and
 * orange matt, the rest between.
 */
export function lookOf(colour: Color, opacity = 1): Look {
  const { h, l } = colour.getHSL({ h: 0, s: 0, l: 0 });
  const { r, g, b } = colour.clone().convertLinearToSRGB();
  const grey = Math.max(r, g, b) - Math.min(r, g, b) < GREY_BELOW;
  if (opacity < SOLID_ABOVE) return { ...FINISHES.glass, finish: "glass", colour: grey ? stageMaterials.glass : undefined };
  if (grey) {
    if (l < BLACK_BELOW) return { finish: "plastic", colour: stageMaterials.black, metal: 0.05, rough: 0.55 };
    if (l > WHITE_ABOVE) return { finish: "plastic", colour: stageMaterials.white, metal: 0, rough: 0.45 };
    return { ...FINISHES.aluminium, finish: "aluminium", colour: l > LIGHT_METAL_ABOVE ? stageMaterials.aluminiumLight : stageMaterials.aluminium };
  }
  if (h < 0.05 || h > 0.95) return { finish: "paint", metal: 0.35, rough: 0.38 };
  if (h > 0.1 && h < 0.19) return { finish: "paint", metal: 0.1, rough: 0.62 };
  return { finish: "paint", metal: 0.2, rough: 0.5 };
}

/** How a part is drawn in the material someone chose: the finish, in their colour if they gave one. */
export function chosenLook({ finish, colour }: MaterialChoice): Look {
  const own = FINISHES[finish];
  return { ...own, finish, colour: colour ?? own.colour };
}

/** Plain paint, for the picture drawn without a graphics chip: with no room to reflect, metal would show black. */
export const PLAIN = { metal: 0, rough: 0.42 };
