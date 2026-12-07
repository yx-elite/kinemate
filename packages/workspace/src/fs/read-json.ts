import { readFile } from "node:fs/promises";
import type { z } from "zod";
import { InvalidFileError, NewerFormatError } from "../errors.ts";

/** A file shape with a `format` number, so old and new files can be told apart. */
export type FileSchema = z.ZodObject<{ format: z.ZodLiteral<number> }>;

/** Reads a JSON file and checks it against its shape. Returns `undefined` if the file doesn't exist. */
export async function readJson<S extends FileSchema>(path: string, schema: S): Promise<z.infer<S> | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    // ENOTDIR: a folder on the way is really a file, so the file can't exist either.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidFileError(path, "", "is not valid JSON");
  }

  const known = schema.shape.format.value;
  const found = (data as { format?: unknown } | null)?.format;
  if (typeof found === "number" && found > known) throw new NewerFormatError(path, found, known);

  return parseFile(path, schema, data);
}

/** Checks `data` against its shape, or throws an error that names the first wrong field. */
export function parseFile<S extends FileSchema>(path: string, schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new InvalidFileError(path, issue.path.join("."), issue.message);
  }
  return result.data;
}
