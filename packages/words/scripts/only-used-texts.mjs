import { readFileSync } from "node:fs";
import { en } from "../src/en/index.ts";
import { usedTexts } from "../src/used-texts.ts";

/**
 * For esbuild: a bundle holds only the texts that `code` asks for, in every language. All of them would
 * be a hundred kilobytes, and a shared file shows twenty.
 */
export const onlyUsedTexts = (code) => ({
  name: "only-used-texts",
  setup(on) {
    on.onLoad({ filter: /[\\/]words[\\/]src[\\/]en[\\/]index\.ts$/ }, () => ({ contents: `export const en = ${JSON.stringify(usedTexts(en, code))};` }));
    on.onLoad({ filter: /[\\/]words[\\/]src[\\/][\w-]+\.json$/ }, ({ path }) => ({ contents: JSON.stringify(usedTexts(JSON.parse(readFileSync(path, "utf8")), code)), loader: "json" }));
  },
});
