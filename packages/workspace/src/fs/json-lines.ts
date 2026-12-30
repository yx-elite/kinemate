import { mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";

/**
 * Adds `value` as one line at the end of `file`, making its folder first. A crash can cut only the
 * last line short, which `readJsonLines` skips. The next line then starts on a line of its own, so it
 * isn't lost with the cut one. `flush` waits until the disk has it, and every line before it: a power cut then keeps them.
 */
export async function appendJsonLine(file: string, value: unknown, { flush = false }: { flush?: boolean } = {}): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const lines = await open(file, "a+");
  try {
    const { size } = await lines.stat();
    const last = Buffer.alloc(1);
    if (size > 0) await lines.read(last, 0, 1, size - 1);
    const cut = size > 0 && last.toString() !== "\n";
    await lines.appendFile(`${cut ? "\n" : ""}${JSON.stringify(value)}\n`);
    if (flush) await lines.sync();
  } finally {
    await lines.close();
  }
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
