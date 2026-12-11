/** The hues a colour is named by, each up to the angle on the colour wheel where the next one starts. */
const HUES: [number, string][] = [
  [15, "Red"],
  [40, "Orange"],
  [70, "Yellow"],
  [165, "Green"],
  [195, "Teal"],
  [255, "Blue"],
  [290, "Purple"],
  [345, "Pink"],
  [360, "Red"],
];

/** How far apart red, green and blue may be, 0 to 1, for a colour to be a grey. */
const GREY_BELOW = 0.08;

/** A colour given as #rrggbb, as red, green and blue from 0 to 1. */
export const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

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
  if (chroma < GREY_BELOW) return light < 0.15 ? "Black" : light < 0.4 ? "Dark grey" : light < 0.75 ? "Grey" : light < 0.95 ? "Light grey" : "White";
  const sixth = most === r ? ((g - b) / chroma + 6) % 6 : most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = HUES.find(([until]) => sixth * 60 < until)![1];
  if (hue === "Orange" && light < 0.35) return "Brown";
  if (light < 0.3) return `Dark ${hue.toLowerCase()}`;
  if (light > 0.75) return `Light ${hue.toLowerCase()}`;
  return hue;
}
