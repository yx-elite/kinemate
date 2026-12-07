import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const hexColour = "/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/";
const hexMessage = "Use a design token (such as bg-lime or var(--km-carbon)), not a hex colour.";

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
          paths: ["fs", "node:fs", "fs/promises", "node:fs/promises"].map((name) => ({
            name,
            message: "Screen code never touches the disk. Use packages/workspace.",
          })),
        },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${hexColour}]`, message: hexMessage },
        { selector: `TemplateElement[value.raw=${hexColour}]`, message: hexMessage },
        { selector: `JSXText[value=${hexColour}]`, message: hexMessage },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
