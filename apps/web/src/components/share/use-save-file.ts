import type { SharedFile } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { editsLanded } from "@/hooks/use-lands-before-version";

/** Where the saving stands. */
type Saving = { at: "choosing" | "saving" } | { at: "saved"; file: SharedFile } | { at: "failed"; why: string; /** What it couldn't save: another choice may work. */ tried: string };
const CHOOSING: Saving = { at: "choosing" };

/**
 * Saves one file with `write`, and says how it goes. `asked` names everything the file depends on: an
 * error goes away once that changes. Closing the window stops a save on its way.
 */
export function useSaveFile(asked: string, write: (signal: AbortSignal) => Promise<SharedFile>) {
  const [saving, setSaving] = useState<Saving>(CHOOSING);
  const stop = useRef<AbortController>(null);
  useEffect(() => () => stop.current?.abort(), []);
  return {
    saving: saving.at === "failed" && saving.tried !== asked ? CHOOSING : saving,
    async save() {
      const mine = new AbortController();
      stop.current = mine;
      setSaving({ at: "saving" });
      try {
        // What you just changed on the page belongs in the file too.
        await editsLanded();
        const file = await write(mine.signal);
        setSaving({ at: "saved", file });
      } catch (failure) {
        if (!mine.signal.aborted) setSaving({ at: "failed", why: (failure as Error).message, tried: asked });
      }
    },
    stopSaving() {
      stop.current?.abort();
      setSaving(CHOOSING);
    },
  };
}
