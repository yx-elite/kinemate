import { backdrops, stagePaper } from "@kinemate/design/tokens";
import { type Background, backedBy, type FactoryLayout, laidOutBy, type VisualStyle } from "@kinemate/schema";
import type { CSSProperties } from "react";
import type { Floor } from "./floor-disc.ts";

/** How bright a colour looks, from 0 to 1, below which the stage counts as dark: the grid and the mark turn light on it. */
const DARK_BELOW = 0.45;

/** Whether #RRGGBB looks dark. Green counts most and blue least, as the eye sees them. */
function looksDark(colour: string) {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < DARK_BELOW;
}

/**
 * How a background shows on a stage. `style` is drawn behind the see-through 3D view; with none,
 * the page's own stage stays. `dark` says whether the floor grid and the view cube should be
 * the light ones: the theme decides, unless the background itself is light or dark. With `scene`,
 * the 3D view draws the scene's photo behind the machine, and with `floor` a round floor under it.
 * With `factory` it builds a factory hall around the machine, a light one, laid out so.
 *
 * The outline is a drawing with a ground of its own, in the colours of the theme: of all backgrounds only the
 * factory shows in it. The realistic factory is one at dusk, so it counts as dark. `paper` is the colour under and
 * behind a ray traced machine, where the background is no place.
 */
export function backdropOf(background: Background | undefined, dark: boolean, visual: VisualStyle = "shaded"): { style?: CSSProperties; dark: boolean; scene: boolean; floor: Floor | null; factory: FactoryLayout | null; paper: string } {
  const { backdrop, colour, factory } = backedBy(background);
  const none = { scene: false, floor: null, factory: null, paper: stagePaper[dark ? "dark" : "light"] };
  if (visual === "outline") return { ...none, dark, factory: backdrop === "factory" ? laidOutBy(factory) : null };
  if (backdrop === "page" || backdrop === "scene") return { ...none, dark, scene: backdrop === "scene" };
  if (backdrop === "factory") return { ...none, dark: visual === "realistic" || visual === "raytraced", factory: laidOutBy(factory) };
  if (backdrop === "colour") return { ...none, style: { background: colour }, dark: looksDark(colour), paper: colour };
  const made = backdrops[backdrop];
  return { ...none, style: { background: made.css }, dark: made.tone === "dark", floor: made.floor, paper: made.paper };
}
