import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { JSON_FOLDER, jsonSchemaFiles } from "./json-schemas.ts";

// Compared as JSON, not as text: Git may give the files Windows line endings.
const parsed = (files: [string, string][]) => Object.fromEntries(files.map(([name, text]) => [name, JSON.parse(text)]));

test("the JSON Schema copies match the Zod shapes", async () => {
  const names = await readdir(JSON_FOLDER);
  const found = await Promise.all(names.map(async (name): Promise<[string, string]> => [name, await readFile(path.join(JSON_FOLDER, name), "utf8")]));
  expect(parsed(found), "Run `pnpm --filter @kinemate/schema json` to make them again.").toEqual(parsed(Object.entries(jsonSchemaFiles())));
});
