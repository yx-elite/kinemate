import { brass, stageFactory, stageMaterials } from "@kinemate/design/tokens";
import type { Part } from "@kinemate/make";

type Paint = { colour: string; metal: number; rough: number; through?: boolean };

/** How each colour word of a plan looks in 3D. */
const PAINTS: Record<Part["colour"], Paint> = {
  steel: { colour: stageMaterials.polished, metal: 0.75, rough: 0.28 },
  zinc: { colour: stageMaterials.steel, metal: 0.6, rough: 0.42 },
  aluminium: { colour: stageMaterials.aluminiumLight, metal: 0.45, rough: 0.5 },
  black: { colour: stageMaterials.black, metal: 0.2, rough: 0.5 },
  frame: { colour: stageMaterials.aluminium, metal: 0.4, rough: 0.55 },
  cover: { colour: stageMaterials.white, metal: 0, rough: 0.6 },
  clear: { colour: stageMaterials.white, metal: 0, rough: 0.2, through: true },
  accent: { colour: stageMaterials.steel, metal: 0.2, rough: 0.5 },
  plastic: { colour: stageMaterials.white, metal: 0, rough: 0.7 },
  rubber: { colour: stageMaterials.rubber, metal: 0, rough: 0.9 },
  brass: { colour: brass, metal: 0.7, rough: 0.35 },
  product: { colour: stageFactory.boxes[0], metal: 0, rough: 0.9, through: true },
};

export const paintOf = (part: Pick<Part, "colour">): Paint => PAINTS[part.colour];
