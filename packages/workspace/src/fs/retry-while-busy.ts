import { setTimeout as sleep } from "node:timers/promises";
import { BusyError, NotAllowedError } from "../errors.ts";

// Windows briefly locks files that a virus scanner, the search indexer or Explorer is reading, and says "not
// allowed" meanwhile. A Mac hears the same from a Windows server, so every system waits for it to pass.
const BUSY_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);

/**
 * `also` is one more code that passes here, such as "ENOTEMPTY" for a folder you delete: Windows still counts a file another
 * program lets go of. Elsewhere "not empty" is a real answer, such as that someone made the folder first.
 */
type RetryOptions = { tries?: number; delayMs?: number; also?: string };

/** Runs `action`, and tries again while the disk says the file is busy. */
export async function retryWhileBusy<T>(action: () => Promise<T>, { tries = 5, delayMs = 100, also }: RetryOptions = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (!BUSY_CODES.has(code) && code !== also) throw error;
      if (attempt >= tries) throw code === "EBUSY" || code === also ? new BusyError(error) : new NotAllowedError(error);
      await sleep(delayMs * attempt);
    }
  }
}
