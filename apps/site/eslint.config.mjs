import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The code of these belongs to programs that run on somebody's computer. A website never has it.
const appOnly = ["ai", "geometry", "library", "programs", "speech", "workspace"].map((name) => ({
  name: `@kinemate/${name}`,
  message: "The website never uses the helper's code.",
}));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": ["error", { paths: appOnly }],
      // The site is plain files. Its pictures are made in every size ahead, and each page loads anew, so its moving parts start clean.
      "@next/next/no-img-element": "off",
      "@next/next/no-html-link-for-pages": "off",
      // Meant for the older kind of Next.js pages: here a layout writes its own <head>.
      "@next/next/no-head-element": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "public/media/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
