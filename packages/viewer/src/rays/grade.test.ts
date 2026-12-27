import { Color } from "three";
import { expect, it } from "vitest";
import { lightOf } from "./grade.ts";

/** What three.js's `NeutralToneMapping` makes of light, which draws the `true` tone. */
function neutral([r, g, b]: number[]) {
  const least = Math.min(r!, g!, b!);
  const off = least < 0.08 ? least - 6.25 * least * least : 0.04;
  const light = [r! - off, g! - off, b! - off];
  const peak = Math.max(...light);
  if (peak < 0.76) return light;
  const top = 1 - 0.24 ** 2 / (peak + 0.24 - 0.76);
  const white = 1 - 1 / (0.15 * (peak - top) + 1);
  return light.map((one) => (one * top * (1 - white)) / peak + top * white);
}
const seen = (hex: string, exposure = 1) => {
  const light = lightOf(new Color(hex), exposure).toArray().map((one) => one * exposure);
  return new Color(...(neutral(light) as [number, number, number])).getRGB({ r: 0, g: 0, b: 0 }, "srgb");
};

it("gives every paper the colour someone chose", () => {
  for (const hex of ["#101318", "#808080", "#f3f4f6", "#f0e68c", "#204060", "#c02040"]) {
    const [asked, got] = [new Color(hex).getRGB({ r: 0, g: 0, b: 0 }, "srgb"), seen(hex, 0.9)];
    for (const part of ["r", "g", "b"] as const) expect(Math.abs(got[part] - asked[part]), `${hex} ${part}`).toBeLessThan(0.02);
  }
});

it("keeps a full colour strong, not washed out", () => {
  const { r, g, b } = seen("#ff0000");
  expect(r).toBeGreaterThan(0.9);
  expect(Math.max(g, b)).toBeLessThan(0.1);
});
