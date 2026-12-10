import { backdrops, sceneTiles } from "@kinemate/design/tokens";
import { type Background, backedBy, type Scene } from "@kinemate/schema";
import type { CSSProperties } from "react";

export const SCENE_NAMES: { value: Scene; label: string }[] = [
  { value: "studio", label: "Studio" },
  { value: "workshop", label: "Workshop" },
  { value: "warehouse", label: "Warehouse" },
  { value: "lab", label: "Lab" },
  { value: "hall", label: "Hall" },
  { value: "photo-studio", label: "Photo studio" },
];

/** A small picture of a scene: its wall above its floor. */
export const scenePicture = (scene: Scene): CSSProperties => ({ backgroundImage: `linear-gradient(${sceneTiles[scene].wall} 58%, ${sceneTiles[scene].floor} 58%)` });

/** How bright a colour looks, from 0 to 1, below which the stage counts as dark: the grid and the mark turn light on it. */
const DARK_BELOW = 0.45;

/** Whether #RRGGBB looks dark. Green counts most and blue least, as the eye sees them. */
function looksDark(colour: string) {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16) / 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < DARK_BELOW;
}

/**
 * How a background shows on a stage. `style` is drawn behind the see-through 3D view; with none,
 * the page's own stage stays. `dark` says whether the floor grid and the selection mark should be
 * the light ones: the theme decides, unless the background itself is light or dark. With `scene`,
 * the 3D view draws the scene's photo behind the machine.
 */
export function backdropOf(background: Background | undefined, dark: boolean): { style?: CSSProperties; dark: boolean; scene: boolean } {
  const { backdrop, colour } = backedBy(background);
  if (backdrop === "page" || backdrop === "scene") return { dark, scene: backdrop === "scene" };
  if (backdrop === "colour") return { style: { background: colour }, dark: looksDark(colour), scene: false };
  return { style: { background: backdrops[backdrop].css }, dark: backdrops[backdrop].tone === "dark", scene: false };
}
