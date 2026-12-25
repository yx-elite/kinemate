import { readdirSync, writeFileSync } from "node:fs";
import { en } from "../src/en/index.ts";
import { marksOf } from "../src/made-from.ts";

/**
 * Says that every translation now fits today's English: `pnpm --filter @kinemate/words translated`. Run it after you
 * wrote the texts that the test in `texts.test.ts` names, never before.
 */
const marks = `${JSON.stringify(marksOf(en), null, 2)}\n`;
const folder = new URL("../src/", import.meta.url);
for (const file of readdirSync(folder).filter((name) => name.endsWith(".json"))) writeFileSync(new URL(`../made-from/${file}`, import.meta.url), marks);
