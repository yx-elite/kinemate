import { LIGHT_LIMITS } from "@kinemate/schema";
import { ShaderChunk } from "three";
import { expect, it } from "vitest";
import { SHADOW_LOOKS, softenShadows } from "./soft-shadow.ts";

/** The function of three.js that says how much of the sun reaches a pixel. */
const getShadow = () => /float getShadow\( sampler2DShadow[^]*?\n\t\t\}/.exec(ShaderChunk.shadowmap_pars_fragment)![0];

it("looks at the same places for every pixel, so a shadow's edge has no dots", () => {
  softenShadows();
  // Where a pixel is on the screen must not change what it gets. When this fails after an update of three.js, its lines changed: see `OWN`.
  expect(getShadow()).not.toContain("gl_FragCoord");
  expect(getShadow().match(/texture\( shadowMap/g)).toHaveLength(SHADOW_LOOKS.length);
  const once = getShadow();
  softenShadows();
  expect(getShadow()).toBe(once);
});

it("fades evenly, whichever way the edge runs", () => {
  // In texels of the shadow map, at the softest light there is. One look blends over a texel by itself.
  const wide = LIGHT_LIMITS.shadowSoftness.max;
  const lit = (across: readonly number[], edge: number) => across.reduce((sum, at) => sum + Math.min(1, Math.max(0, at * wide - edge + 0.5)), 0) / across.length;
  for (let way = 0; way < 180; way += 5) {
    const [x, y] = [Math.cos((way * Math.PI) / 180), Math.sin((way * Math.PI) / 180)];
    const across = SHADOW_LOOKS.map((look) => look[0] * x + look[1] * y);
    for (let edge = -wide; edge < wide; edge += 0.5) expect(Math.abs(lit(across, edge + 0.5) - lit(across, edge)), `at ${way}°`).toBeLessThan(0.15);
  }
});
