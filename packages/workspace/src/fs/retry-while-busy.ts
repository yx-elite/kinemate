import { setTimeout as sleep } from "node:timers/promises";
import { BusyError } from "../errors.ts";

// Windows briefly locks files that a virus scanner, the search indexer or Explorer is reading.
const BUSY_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);

export type RetryOptions = { tries?: number; delayMs?: number };

/** Runs `action`, and tries again while the disk says the file is busy. */
export async function retryWhileBusy<T>(action: () => Promise<T>, { tries = 5, delayMs = 100 }: RetryOptions = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (!BUSY_CODES.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
      if (attempt >= tries) throw new BusyError(error);
      await sleep(delayMs * attempt);
    }
  }
}
