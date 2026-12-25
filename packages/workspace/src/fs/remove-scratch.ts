import { rm } from "node:fs/promises";
import { retryWhileBusy } from "./retry-while-busy.ts";

/**
 * Deletes a folder that only helped to make something, such as a job's. It never fails, so what was
 * made stays made: a folder that another program holds open, such as a virus scanner on Windows, is
 * tried again for a moment and then stays. `cleanLeftovers` and the helper's next start delete it.
 */
export async function removeScratch(folder: string): Promise<void> {
  await retryWhileBusy(() => rm(folder, { recursive: true, force: true })).catch((error: unknown) => console.error(`Kinemate couldn't delete ${folder}:`, error));
}
