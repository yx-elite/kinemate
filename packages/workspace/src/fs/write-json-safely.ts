import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { type FileSchema, parseFile } from "./read-json.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

/**
 * Checks `data` against its shape, writes it to a temporary file, then renames it over `target`.
 * A rename is all or nothing, so a crash halfway leaves the old file whole. The folder is made when
 * it is missing, unless `makeFolder` is false: then a missing folder fails the write.
 */
export async function writeJsonSafely<S extends FileSchema>(target: string, schema: S, data: z.infer<S>, { makeFolder = true } = {}): Promise<void> {
  const text = jsonText(target, schema, data);
  if (makeFolder) await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, text, "utf8");
    await retryWhileBusy(() => rename(temp, target));
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** `data` as the text of a Kinemate file, after checking it against its shape. */
export function jsonText<S extends FileSchema>(target: string, schema: S, data: z.infer<S>): string {
  return `${JSON.stringify(parseFile(target, schema, data), null, 2)}\n`;
}
