import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// For tests of what an older Kinemate does with a newer one's files. The browser tests use it too, so nothing of Vitest is in it.

/** Every file and folder under `root` by its path, each file with all its bytes and a folder with null. */
export async function contents(root: string): Promise<Record<string, string | null>> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const read = entries.map(async (entry) => {
    const file = path.join(entry.parentPath, entry.name);
    return [path.relative(root, file).split(path.sep).join("/"), entry.isDirectory() ? null : await readFile(file, "base64")] as const;
  });
  return Object.fromEntries((await Promise.all(read)).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Saves `file` as a newer Kinemate would: in a higher format, with `changes`. A file that isn't there yet holds nothing else. */
export async function saveNewer(file: string, changes: object = {}): Promise<void> {
  const known = await readFile(file, "utf8").then(JSON.parse, () => ({}));
  await writeFile(file, JSON.stringify({ ...known, format: 2, ...changes }));
}
