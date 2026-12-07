import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { retryWhileBusy } from "./retry-while-busy.ts";

/** What is in `folder`. A folder that doesn't exist yet counts as empty. */
export async function readFolder(folder: string): Promise<Dirent[]> {
  try {
    return await retryWhileBusy(() => readdir(folder, { withFileTypes: true }));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
