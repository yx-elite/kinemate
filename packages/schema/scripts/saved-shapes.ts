// Stores the shape of every saved file: `pnpm --filter @kinemate/schema shapes`.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { mayStay, savedShapes, SHAPES_FOLDER } from "../src/saved-shapes.ts";

await mkdir(SHAPES_FOLDER, { recursive: true });
for (const [name, { own, shape }] of Object.entries(savedShapes())) {
  const file = path.join(SHAPES_FOLDER, name);
  const stored = await readFile(file, "utf8").then(JSON.parse, () => undefined);
  if (isDeepStrictEqual(stored, shape)) continue;
  if (stored && !mayStay(own, stored, shape)) {
    console.error(`${name} stays as it is: this change needs a new format. See "Raise a format" in docs/workspace-files.md.`);
    process.exitCode = 1;
    continue;
  }
  await writeFile(file, `${JSON.stringify(shape, null, 2)}\n`, "utf8");
  console.log(`Wrote ${name}`);
}
