import { type FileHandle, open } from "node:fs/promises";
import type { z } from "zod";
import { InvalidFileError, NewerFormatError } from "../errors.ts";

/** A file shape with a `format` number, so old and new files can be told apart. */
export type FileSchema = z.ZodObject<{ format: z.ZodLiteral<number> }>;

/**
 * The biggest file Kinemate reads as JSON. The parts list of a 2 GB STEP file is tens of MB, so a
 * bigger file is broken, or was made to fill the memory of whoever opens it.
 */
const MOST_BYTES = 256 * 2 ** 20;

/** Reads a JSON file and checks it against its shape. Returns `undefined` if the file doesn't exist. */
export async function readJson<S extends FileSchema>(path: string, schema: S): Promise<z.infer<S> | undefined> {
  let file: FileHandle;
  try {
    file = await open(path, "r");
  } catch (error) {
    // ENOTDIR: a folder on the way is really a file, so the file can't exist either.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
  let text: string;
  try {
    // The size of the open file, so nobody can swap in a bigger one before it is read.
    const { size } = await file.stat();
    if (size > MOST_BYTES) throw new InvalidFileError(path, "", `is ${Math.round(size / 2 ** 20)} MB, too big to be a Kinemate file`);
    text = await file.readFile("utf8");
  } finally {
    await file.close();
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
