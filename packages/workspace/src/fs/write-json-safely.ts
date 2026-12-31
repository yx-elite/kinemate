import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { assertNotNewer, type FileSchema, parseFile } from "./read-json.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

/**
 * Checks `data` against its shape and writes it over `target` with `writeTextSafely`. `compact`
 * leaves out the spaces and line breaks, for big files that only Kinemate reads. Fails with
 * `NewerFormatError` when a newer Kinemate saved the file that is there: that one always stays.
 */
export async function writeJsonSafely<S extends FileSchema>(target: string, schema: S, data: z.infer<S>, { makeFolder = true, compact = false, beforeRename }: SafeWrite & { compact?: boolean } = {}): Promise<void> {
  const text = jsonText(target, schema, data, compact);
  await assertNotNewer(target, schema);
  return writeTextSafely(target, text, { makeFolder, beforeRename });
}

/** `beforeRename` runs once the new text is on disk, right before it takes the old file's place. If it throws, nothing changes. */
type SafeWrite = { makeFolder?: boolean; beforeRename?: () => Promise<void> };

/**
 * Writes `text` to a temporary file, then renames it over `target`. A rename is all or nothing, so
 * a crash halfway leaves the old file whole. `flush` waits until the disk has the text: without it, a
 * power cut could keep the rename and lose the text. The folder is made when it is missing, unless
 * `makeFolder` is false: then a missing folder fails the write.
 */
export const writeTextSafely = (target: string, text: string, options?: SafeWrite): Promise<void> => writeFileSafely(target, text, options);

/** As `writeTextSafely`, also for content that is no text, such as a packed file. */
export async function writeFileSafely(target: string, content: string | Uint8Array, { makeFolder = true, beforeRename }: SafeWrite = {}): Promise<void> {
  if (makeFolder) await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, content, { flush: true });
    await beforeRename?.();
    await retryWhileBusy(() => rename(temp, target));
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** True for the name of a temporary file of `writeTextSafely`. One is left only when the computer or the app stopped before its rename. */
export const isTemporary = (name: string) => /\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/.test(name);

/** `data` as Kinemate JSON text, already checked against its shape. */
export const formatJson = (data: unknown, compact = false): string => `${JSON.stringify(data, null, compact ? undefined : 2)}\n`;

/** `data` as the text of a Kinemate file, after checking it against its shape. */
export function jsonText<S extends FileSchema>(target: string, schema: S, data: z.infer<S>, compact = false): string {
  return formatJson(parseFile(target, schema, data), compact);
}
