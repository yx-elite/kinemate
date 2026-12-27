import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, it } from "vitest";

it("serves the denoiser's weights as their package has them", () => {
  const own = readFileSync(createRequire(import.meta.url).resolve("oidn-weights/rt_hdr_alb_nrm.tza"));
  expect(readFileSync(new URL("../public/rays/rt_hdr_alb_nrm.tza", import.meta.url)).equals(own)).toBe(true);
});
