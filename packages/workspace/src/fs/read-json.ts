import { type FileHandle, open } from "node:fs/promises";
import { problemsOf } from "@kinemate/schema";
import { say } from "@kinemate/words";
import type { z } from "zod";
import { InvalidFileError, NewerFormatError } from "../errors.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

type FileShape = z.ZodObject<{ format: z.ZodLiteral<number> }>;
/** A file shape with a `format` number, so old and new files can be told apart, or a `z.preprocess` that first puts an older file into that shape. */
export type FileSchema = FileShape | z.ZodPreprocess<FileShape>;

const shapeOf = (schema: FileSchema) => ("out" in schema ? schema.out : schema).shape;

/**
 * The biggest file Kinemate reads as JSON. The parts list of a 2 GB STEP file is tens of MB, so a
 * bigger file is broken, or was made to fill the memory of whoever opens it.
 */
const MOST_BYTES = 256 * 2 ** 20;

/** Reads a JSON file as UTF-8 within `MOST_BYTES`, returning `undefined` when it doesn't exist. */
export async function readJsonText(path: string): Promise<string | undefined> {
  let file: FileHandle;
  try {
    file = await open(path, "r");
  } catch (error) {
    // ENOTDIR: a folder on the way is really a file, so the file can't exist either.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
  try {
    // The size of the open file, so nobody can swap in a bigger one before it is read.
    const { size } = await file.stat();
    if (size > MOST_BYTES) throw new InvalidFileError(path, "", say("errors.fileTooBig", { size: Math.round(size / 2 ** 20) }));
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

/** Reads a JSON file and checks it against its shape, giving both the parsed data and its raw text. Returns `undefined` if the file doesn't exist. */
export async function readJsonWithText<S extends FileSchema>(path: string, schema: S): Promise<{ data: z.infer<S>; text: string } | undefined> {
  const text = await readJsonText(path);
  if (text === undefined) return undefined;
  return { data: parseJsonText(path, schema, text), text };
}

/** Parses already-read JSON `text` for `path`, checking `format` and `schema`. */
export function parseJsonText<S extends FileSchema>(path: string, schema: S, text: string): z.infer<S> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidFileError(path, "", say("errors.notJson"));
  }

  const known = shapeOf(schema).format.value;
  const found = (data as { format?: unknown } | null)?.format;
  if (typeof found === "number" && found > known) throw new NewerFormatError(path, found, known);

  return parseFile(path, schema, data);
}

/** Reads a JSON file and checks it against its shape. Returns `undefined` if the file doesn't exist. */
export async function readJson<S extends FileSchema>(path: string, schema: S): Promise<z.infer<S> | undefined> {
  return (await readJsonWithText(path, schema))?.data;
}

/**
 * As `readJson`, for a file the module goes on without: a damaged one counts as `broken`. That is the only
 * error that does. A file the disk is busy with is waited for, and one that still can't be read fails, as
 * does one of a newer Kinemate: nobody knows what is in it.
 */
export async function readUnlessBroken<S extends FileSchema, B>(path: string, schema: S, broken: B): Promise<z.infer<S> | B | undefined> {
  try {
    return await retryWhileBusy(() => readJson(path, schema));
  } catch (error) {
    if (error instanceof InvalidFileError) return broken;
    throw error;
  }
}

/** Checks `data` against its shape, or throws an error that names the first wrong field. */
export function parseFile<S extends FileSchema>(path: string, schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new InvalidFileError(path, result.error.issues[0].path.join("."), problemsOf(result.error)[0]);
  }
  return result.data as z.infer<S>;
}
