import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const hexColour = "/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/";
const hexMessage = "Use a design token (such as bg-lime or var(--km-carbon)), not a hex colour.";
const hexRules = [
  { selector: `Literal[value=${hexColour}]`, message: hexMessage },
  { selector: `TemplateElement[value.raw=${hexColour}]`, message: hexMessage },
  { selector: `JSXText[value=${hexColour}]`, message: hexMessage },
];

// Corners, rings, shadows, dashed edges and blur come from the recipes in globals.css, so every
// screen looks the same. rounded-full stays allowed for dots.
const oneOffClass = "/(^|[\\s:])(rounded(?!-full\\b)\\b|shadow(-|\\s|$)|ring(-|\\s|$)|border-dashed|backdrop-)/";
const oneOffMessage =
  "Use a recipe from globals.css (such as raised, item, field, card, float, slot or tag), not a one-off corner, ring, shadow or blur class.";
const recipeRules = [
  { selector: `Literal[value=${oneOffClass}]`, message: oneOffMessage },
  { selector: `TemplateElement[value.raw=${oneOffClass}]`, message: oneOffMessage },
];

const diskImports = ["fs", "node:fs", "fs/promises", "node:fs/promises"].map((name) => ({
  name,
  message: "Screen code never touches the disk. Use packages/workspace.",
}));
const helperImports = [
  { name: "@kinemate/ai", message: "Screens never use @kinemate/ai. Ask the helper through /api/provider." },
  { name: "@kinemate/geometry", message: "Screens never start the worker. Ask the helper through the jobs routes." },
  { name: "@kinemate/programs", message: "Screens never start programs. Only the helper does." },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [...diskImports, ...helperImports],
        },
      ],
      "no-restricted-syntax": ["error", ...hexRules, ...recipeRules],
    },
  },
  {
    // Only the helper, its routes and src/server, starts programs and reads the keychain.
    files: ["src/app/api/**/*.ts", "src/server/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: { "no-restricted-imports": ["error", { paths: diskImports }] },
  },
  {
    // The brand page shows the logo kit on its own boards, outside the app's look.
    files: ["src/app/brand/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...hexRules] },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
