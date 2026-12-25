import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Only for test files. `index.ts` and `contract.ts` can't use it: the recorders in `scripts/` load them too, without Vitest.

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

/** A new empty folder for a test. It is deleted when the test file is done. */
export async function scratchFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-ai-"));
  scratch.push(folder);
  return folder;
}
