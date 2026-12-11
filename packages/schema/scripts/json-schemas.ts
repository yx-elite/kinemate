// Writes the JSON Schema copies of the shapes Python uses: `pnpm --filter @kinemate/schema json`.
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { JSON_FOLDER, jsonSchemaFiles } from "../src/json-schemas.ts";

await rm(JSON_FOLDER, { recursive: true, force: true });
await mkdir(JSON_FOLDER, { recursive: true });
const files = Object.entries(jsonSchemaFiles());
for (const [name, text] of files) await writeFile(path.join(JSON_FOLDER, name), text, "utf8");
console.log(`Wrote ${files.length} files to ${JSON_FOLDER}`);
