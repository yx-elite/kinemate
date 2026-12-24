import { t } from "@kinemate/words";

/** The hues a colour is named by, each up to the angle on the colour wheel where the next one starts. */
const HUES = [
  [15, "red"],
  [40, "orange"],
  [70, "yellow"],
  [165, "green"],
  [195, "teal"],
  [255, "blue"],
  [290, "purple"],
  [345, "pink"],
  [360, "red"],
] as const;

/** How far apart red, green and blue may be, 0 to 1, for a colour to be a grey. */
const GREY_BELOW = 0.08;

/** A colour given as #rrggbb, as red, green and blue from 0 to 1. */
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

/**
 * An everyday name for a colour given as #rrggbb, such as "Light grey" or "Dark blue": a STEP file
 * names no colours, and a code like #a9b0b8 tells most people nothing.
 */
export function colourName(hex: string): string {
  const [r, g, b] = rgb(hex);
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const light = (most + least) / 2;
  const chroma = most - least;
  if (chroma < GREY_BELOW) return t(light < 0.15 ? "look.colours.black" : light < 0.4 ? "look.colours.darkGrey" : light < 0.75 ? "look.colours.grey" : light < 0.95 ? "look.colours.lightGrey" : "look.colours.white");
  const sixth = most === r ? ((g - b) / chroma + 6) % 6 : most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = HUES.find(([until]) => sixth * 60 < until)![1];
  // An orange is brown before other colours are dark.
  if (light < (hue === "orange" ? 0.35 : 0.3)) return t(`look.colours.dark.${hue}`);
  return light > 0.75 ? t(`look.colours.light.${hue}`) : t(`look.colours.plain.${hue}`);
}
