import { readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { KinemateError } from "../errors.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";
import { readFolder } from "./read-folder.ts";
import { type FileSchema, readJson } from "./read-json.ts";

/** Folder names such as "rev01": `prefix`, then a number at least `width` digits long. */
export type Numbering = { prefix: string; width: number };

/**
 * Numbered folders in `parent` that each hold one record file, such as source/rev01/revision.json.
 * The record is written last, so a folder without one is unfinished: a crash came between making
 * the folder and writing its record. When records can be deleted, a deleted one is renamed to
 * `deleted(name)`, and its folder stays, so its number is never used again.
 */
export type NumberedRecords = Numbering & { parent: string; record: (name: string) => string; deleted?: (name: string) => string };

/** A record as the screens list it: its folder name as `id`, without the file's `format`. */
export type Listed<S extends FileSchema> = Omit<z.infer<S>, "format"> & { id: string };

/** The names in `names` that follow `numbering`, with their numbers, biggest first. */
export function numbered(names: string[], { prefix }: Numbering): { name: string; number: number }[] {
  return names
    .flatMap((name) => {
      const digits = name.startsWith(prefix) ? name.slice(prefix.length) : "";
      return /^\d+$/.test(digits) ? [{ name, number: Number(digits) }] : [];
    })
    .sort((a, b) => b.number - a.number);
}

/**
 * Moves the finished folder `source`, which already holds its record, to the folder after the
 * biggest one in `parent`, in one rename, and returns its name: rev03 after rev02, rev100 after
 * rev99. A folder can't be renamed onto a full one, so when someone else took that number first, it
 * tries the next at once: Windows calls that clash busy, and waiting would only lose the race again.
 * Nothing is ever made half way: until the rename, the record is not in `parent` at all.
 */
export async function moveToNextNumberedFolder(source: string, { parent, ...numbering }: Numbering & { parent: string }): Promise<string> {
  const [last] = numbered(await readdir(parent), numbering);
  for (let number = (last?.number ?? 0) + 1; ; number++) {
    const name = `${numbering.prefix}${String(number).padStart(numbering.width, "0")}`;
    const target = path.join(parent, name);
    const moved = await retryWhileBusy(() =>
      rename(source, target).then(
        () => true,
        async (error: unknown) => {
          if (await exists(target)) return false;
          throw error;
        },
      ),
    );
    if (moved) return name;
  }
}

/**
 * Every finished record, newest first. A missing `parent` counts as empty. A record that can't be read fails the
 * list, unless `broken` takes it: then the others are listed. A disk that fails is no broken record, so it always fails.
 */
export async function listRecords<S extends FileSchema>(records: NumberedRecords, schema: S, broken?: (id: string, error: KinemateError) => void): Promise<Listed<S>[]> {
  const listed = await Promise.all(
    numbered(await namesIn(records.parent), records).map(async ({ name }) => {
      try {
        const saved = await readJson(records.record(name), schema);
        return saved ? [withId(name, saved)] : [];
      } catch (error) {
        if (!broken || !(error instanceof KinemateError)) throw error;
        broken(name, error);
        return [];
      }
    }),
  );
  return listed.flat();
}

/** The newest finished record, such as "rev02", or null when there is none. */
export async function newestRecord(records: NumberedRecords): Promise<string | null> {
  for (const { name } of numbered(await namesIn(records.parent), records)) {
    if (await exists(records.record(name))) return name;
  }
  return null;
}

/**
 * Deletes what cancelled or crashed saves left: the folders they make a record in first, whose names start with
 * `temp`, and every unfinished folder. Call it only when nobody can be writing one, such as right after you become the builder.
 */
export async function removeRecordLeftovers(records: NumberedRecords, temp: string): Promise<void> {
  const temps = (await namesIn(records.parent)).filter((name) => name.startsWith(temp));
  await Promise.all([...temps.map((name) => rm(path.join(records.parent, name), { recursive: true, force: true })), removeUnfinished(records)]);
}

async function removeUnfinished(records: NumberedRecords): Promise<void> {
  const names = numbered(await namesIn(records.parent), records).map(({ name }) => name);
  // Only a record that is surely missing makes a folder unfinished. A drive that is slow to answer must never cost a record.
  const isKept = async (name: string) => (await exists(records.record(name))) || (records.deleted !== undefined && (await exists(records.deleted(name))));
  const unfinished = await Promise.all(names.map(async (name) => ((await isKept(name)) ? [] : [name])));
  await Promise.all(unfinished.flat().map((name) => rm(path.join(records.parent, name), { recursive: true, force: true })));
}

export function withId<T extends { format: unknown }>(id: string, { format: _, ...saved }: T): Omit<T, "format"> & { id: string } {
  return { id, ...saved };
}

export const namesIn = async (folder: string) => (await readFolder(folder)).map((entry) => entry.name);

/** True when `file` exists. Fails, instead of guessing, when the disk can't say. */
async function exists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}
