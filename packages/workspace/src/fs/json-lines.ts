import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";

/**
 * Adds `value` as one line at the end of `file`, making its folder first. A crash can cut only the
 * last line short, which `readJsonLines` skips.
 */
export async function appendJsonLine(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(value)}\n`);
}

/**
 * The lines of `file` that are JSON of `schema`'s shape, in order. A line that isn't, such as one a
 * crash cut short or one a newer Kinemate wrote, is skipped. A missing file has no lines.
 */
export async function readJsonLines<S extends z.ZodType>(file: string, schema: S): Promise<z.infer<S>[]> {
  const text = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  return text.split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const parsed = schema.safeParse(JSON.parse(line));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
}
