// Writes the JSON Schema copies of the shapes Python uses: `pnpm --filter @kinemate/schema json`.
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { JSON_FOLDER, jsonSchemaFiles } from "../src/json-schemas.ts";

await rm(JSON_FOLDER, { recursive: true, force: true });
await mkdir(JSON_FOLDER, { recursive: true });
for (const [name, text] of Object.entries(jsonSchemaFiles())) await writeFile(path.join(JSON_FOLDER, name), text, "utf8");
console.log(`Wrote ${Object.keys(jsonSchemaFiles()).length} files to ${JSON_FOLDER}`);
