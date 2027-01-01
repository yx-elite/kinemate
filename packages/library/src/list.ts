import path from "node:path";
import { LibraryList } from "@kinemate/schema";
import { localDataFolder, readJson, writeJsonSafely } from "@kinemate/workspace";
import { z } from "zod";

/** Where the list is. Tests and a try-out of new samples name another place in KINEMATE_LIBRARY. */
const listUrl = () => process.env.KINEMATE_LIBRARY || "https://github.com/yx-elite/kinemate-library/releases/download/list/list.json";
/** The list as this computer read it last. It is asked for again once it is this old, so nobody's network counts as busy. */
const KEEP_MS = 24 * 60 * 60_000;
const WAIT_MS = 10_000;
const MOST_BYTES = 1_000_000;

/** What downloads are kept in. They belong to this computer. */
export const libraryFolder = () => path.join(localDataFolder(), "library");
const keptFile = () => path.join(libraryFolder(), "list.json");

/** The list as it came, with where from, when, and by which version of Kinemate: 0.1.1 and older ones didn't say. What this app doesn't know stays in it: a newer app on this computer may. */
const KeptList = z.object({ format: z.literal(1), from: z.string(), askedAt: z.iso.datetime(), version: z.string().optional(), list: z.unknown() });

/**
 * What Kinemate, here in `version`, offers to download. It asks the internet once a day at most, and at once after an update.
 * It goes on with the list from before when it can't be reached. Null when there is none at all.
 */
export async function libraryList(version: string, now = Date.now()): Promise<LibraryList | null> {
  const from = listUrl();
  const kept = await readJson(keptFile(), KeptList).catch(() => null);
  const before = kept?.from === from ? (LibraryList.safeParse(kept.list).data ?? null) : null;
  const age = kept ? now - Date.parse(kept.askedAt) : Infinity;
  if (before && kept?.version === version && age >= 0 && age < KEEP_MS) return before;
  try {
    const response = await fetch(from, { signal: AbortSignal.timeout(WAIT_MS) });
    if (!response.ok) return before;
    const text = await response.text();
    if (text.length > MOST_BYTES) return before;
    const list: unknown = JSON.parse(text);
    const read = LibraryList.parse(list);
    await writeJsonSafely(keptFile(), KeptList, { format: 1, from, askedAt: new Date(now).toISOString(), version, list }).catch(() => {});
    return read;
  } catch {
    return before;
  }
}
