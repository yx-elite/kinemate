import { type FileHandle, open } from "node:fs/promises";
import { problemsOf } from "@kinemate/schema";
import { say } from "@kinemate/words";
import type { z } from "zod";
import { InvalidFileError, NewerFormatError } from "../errors.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

type FileShape = z.ZodObject<{ format: z.ZodLiteral<number> }>;
type Formats = FileShape | z.ZodDiscriminatedUnion<readonly FileShape[], "format">;
/**
 * A file shape with a `format` number, so old and new files can be told apart, a `z.preprocess` that first puts an older
 * file into that shape, or a choice of shapes, each with its own format: a file is saved in the lowest one that holds it.
 */
export type FileSchema = Formats | z.ZodPreprocess<Formats>;

/** Every `format` a shape knows, the highest first. */
const formatsKnown = (schema: FileSchema): number[] => ("out" in schema ? formatsKnown(schema.out) : "options" in schema ? schema.options.flatMap(formatsKnown).sort((a, b) => b - a) : [schema.shape.format.value]);
const formatKnown = (schema: FileSchema): number => formatsKnown(schema)[0]!;

/**
 * The biggest file Kinemate reads as JSON. The parts list of a 2 GB STEP file is tens of MB, so a
 * bigger file is broken, or was made to fill the memory of whoever opens it.
 */
const MOST_BYTES = 256 * 2 ** 20;

/** Opens a file to read, or gives undefined when it doesn't exist. */
async function openThere(path: string): Promise<FileHandle | undefined> {
  try {
    return await open(path, "r");
  } catch (error) {
    // ENOTDIR: a folder on the way is really a file, so the file can't exist either.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

/** Reads a JSON file as UTF-8 within `MOST_BYTES`, returning `undefined` when it doesn't exist. */
export async function readJsonText(path: string): Promise<string | undefined> {
  const file = await openThere(path);
  if (!file) return undefined;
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

/** Bytes at the start of a file that surely hold its `format`: every file Kinemate writes starts with it. */
const FORMAT_WITHIN = 256;

/**
 * The `format` of the file at `path`, when it is a higher one than `schema` knows: a newer Kinemate saved it. Undefined for
 * any other file, also a missing or a damaged one. It reads only the start of the file, so a list can ask it of many.
 */
export async function newerFormat(path: string, schema: FileSchema): Promise<number | undefined> {
  const start = await retryWhileBusy(() => readStart(path));
  if (start === undefined) return undefined;
  const found = formatAt(start) ?? formatIn(await retryWhileBusy(() => readJsonText(path)));
  return found !== undefined && found > formatKnown(schema) ? found : undefined;
}

/** The first bytes of a file as text, or undefined when it doesn't exist. */
async function readStart(path: string): Promise<string | undefined> {
  const file = await openThere(path);
  if (!file) return undefined;
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(FORMAT_WITHIN), 0, FORMAT_WITHIN, 0);
    return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await file.close();
  }
}

/** The `format` a text starts with, as Kinemate writes it. */
function formatAt(start: string): number | undefined {
  const digits = /^\s*\{\s*"format"\s*:\s*(\d+)\s*[,}]/.exec(start)?.[1];
  return digits === undefined ? undefined : Number(digits);
}

/** The `format` anywhere in a JSON text, such as one someone edited by hand. */
function formatIn(text: string | undefined): number | undefined {
  try {
    const { format } = JSON.parse(text ?? "") as { format?: unknown };
    return typeof format === "number" ? format : undefined;
  } catch {
    return undefined;
  }
}

/** Fails with `NewerFormatError` when a newer Kinemate saved the file at `path`. Call it before writing over a file, or taking one away. */
export async function assertNotNewer(path: string, schema: FileSchema): Promise<void> {
  const found = await newerFormat(path, schema);
  if (found !== undefined) throw new NewerFormatError(path, found, formatKnown(schema));
}

/**
 * Parses already-read JSON `text` for `path`, checking `format` and `schema`.
 *
 * A file of a higher format can hold anything, so it fails with `NewerFormatError`, unless the file itself says that
 * this Kinemate reads it right: its `readableFrom` is the lowest format whose Kinemate does. What is new in it is
 * left out then, so what comes back is only for looking: `newerIn` keeps every such module from being changed.
 */
export function parseJsonText<S extends FileSchema>(path: string, schema: S, text: string): z.infer<S> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new InvalidFileError(path, "", say("errors.notJson"));
  }

  const known = formatKnown(schema);
  const { format: found, readableFrom } = (data ?? {}) as { format?: unknown; readableFrom?: unknown };
  if (typeof found === "number" && found > known) {
    // Anything but a whole number from 1 to the file's own format says nothing, and so does none at all: then it isn't safe to show.
    const says = typeof readableFrom === "number" && Number.isInteger(readableFrom) && readableFrom >= 1 && readableFrom <= found;
    for (const format of says ? formatsKnown(schema).filter((one) => one >= readableFrom) : []) {
      const read = schema.safeParse({ ...(data as object), format });
      if (read.success) return read.data as z.infer<S>;
    }
    throw new NewerFormatError(path, found, known);
  }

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
