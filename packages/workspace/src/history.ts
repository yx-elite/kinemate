import { randomUUID } from "node:crypto";
import path from "node:path";
import { HistoryFile, type HistoryList } from "@kinemate/schema";
import { namesIn } from "./fs/numbered-folders.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { modulePaths } from "./paths.ts";

/** The newest events the history gives at once. */
export const HISTORY_PAGE = 50;

/**
 * Writes down one thing that happened to the module, in a file of its own named by the time, so two
 * computers never write the same file. History is a record for people: a failure to write it never
 * stops the work, so it is only logged.
 */
export async function recordEvent(root: string, moduleId: string, event: Omit<HistoryFile, "format" | "at">): Promise<void> {
  const at = new Date().toISOString();
  const name = `${at.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}.json`;
  try {
    await writeJsonSafely(path.join(modulePaths(root, moduleId).history, name), HistoryFile, { format: 1, at, ...event });
  } catch (error) {
    console.error("Kinemate couldn't write the module's history:", error);
  }
}

/**
 * The module's newest `limit` events, newest first, and how many there are in all. A file that can't
 * be read is left out. Anyone can read it.
 */
export async function listHistory(root: string, moduleId: string, limit = HISTORY_PAGE): Promise<HistoryList> {
  const folder = modulePaths(root, moduleId).history;
  const names = (await namesIn(folder))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .reverse();
  const read = await Promise.all(
    names.slice(0, limit).map(async (name) => {
      const file = await readJson(path.join(folder, name), HistoryFile).catch(() => undefined);
      if (!file) return [];
      const { format: _, ...event } = file;
      return [{ ...event, id: name.slice(0, -".json".length) }];
    }),
  );
  return { events: read.flat(), total: names.length };
}
