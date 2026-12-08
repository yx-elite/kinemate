import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach } from "vitest";

const made: string[] = [];
afterAll(() => Promise.all(made.map((folder) => rm(folder, { recursive: true, force: true }))));

/** A new empty folder, deleted after the test file. */
export async function tempFolder(label: string): Promise<string> {
  const folder = await mkdtemp(path.join(os.tmpdir(), `km-${label}-`));
  made.push(folder);
  return folder;
}

/** Each test gets its own settings folder, never your real one. */
export function useTempHome(): void {
  beforeEach(async () => {
    process.env.KINEMATE_HOME = await tempFolder("home");
  });
}

/** Every file and folder under `root`, as sorted relative paths. Folders end in "/". */
export async function tree(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .map((entry) => {
      const relative = path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
      return entry.isDirectory() ? `${relative}/` : relative;
    })
    .sort();
}

/** A small STEP file. Different `seed`s give different files. */
export const stepText = (seed: string) => Buffer.from(`ISO-10303-21;\r\nHEADER;\r\n/* ${seed} */\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n`);
