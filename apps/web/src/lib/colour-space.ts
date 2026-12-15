/** A colour as hue (0 to 360), saturation and lightness (0 to 1). */
export type Hsl = { h: number; s: number; l: number };

/** Red, green and blue from 0 to 255 as #rrggbb. */
export const hexOf = (red: number, green: number, blue: number) => `#${[red, green, blue].map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

/** #rrggbb as red, green and blue from 0 to 255. */
export const channels = (hex: string): [number, number, number] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** Whether `text` is a colour as #rrggbb. */
export const isHex = (text: string) => /^#[0-9a-f]{6}$/i.test(text);

/** A colour by hue, saturation and lightness as #rrggbb. */
export function hslToHex({ h, s, l }: Hsl) {
  const turn = (n: number) => (n + h / 30) % 12;
  const reach = s * Math.min(l, 1 - l);
  const part = (n: number) => 255 * (l - reach * Math.max(-1, Math.min(turn(n) - 3, 9 - turn(n), 1)));
  return hexOf(part(0), part(8), part(4));
}

/** #rrggbb by hue, saturation and lightness. A grey has hue 0. */
export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = channels(hex).map((part) => part / 255);
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const l = (most + least) / 2;
  const chroma = most - least;
  if (chroma === 0) return { h: 0, s: 0, l };
  const s = chroma / (1 - Math.abs(2 * l - 1));
  const sixth = most === r ? ((g - b) / chroma + 6) % 6 : most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  return { h: sixth * 60, s, l };
}

/** How far apart two colours look, roughly: the distance between them in red, green and blue. */
export function distance(one: string, other: string) {
  const a = channels(one);
  const b = channels(other);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
