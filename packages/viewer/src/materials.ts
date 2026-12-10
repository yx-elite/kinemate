// Automatic materials. A STEP file gives each part a colour and nothing else, so every part comes
// in as plain paint. The colour is still a good clue to what the part is made of: machine builders
// leave bare metal grey, and colour what is painted or plastic.

/** What a part looks like it is made of. */
export type MaterialKind = "metal" | "paint" | "plastic" | "rubber";

/** How a kind of material takes the light: `metal` 0 to 1, and `rough` from mirror (0) to matt (1). */
export const KINDS: Record<MaterialKind, { metal: number; rough: number }> = {
  metal: { metal: 0.9, rough: 0.38 },
  paint: { metal: 0, rough: 0.42 },
  plastic: { metal: 0, rough: 0.55 },
  rubber: { metal: 0, rough: 0.9 },
};

/**
 * The kind of material a colour most likely stands for. `red`, `green` and `blue` are 0 to 1, as
 * the eye sees them (sRGB). A colour with hardly any colour in it is a grey: dark greys are rubber
 * or black plastic, very light ones white plastic, and the ones between bare metal. Anything with
 * real colour is paint.
 */
export function kindOf(red: number, green: number, blue: number): MaterialKind {
  const most = Math.max(red, green, blue);
  const least = Math.min(red, green, blue);
  const light = (most + least) / 2;
  const colourful = most === least ? 0 : (most - least) / (1 - Math.abs(2 * light - 1));
  if (colourful > 0.18 && most - least > 0.08) return "paint";
  if (light < 0.22) return "rubber";
  if (light > 0.86) return "plastic";
  return "metal";
}
