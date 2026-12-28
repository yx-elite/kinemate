import { stat } from "node:fs/promises";

/** What identifies one file on disk, including size and inode for network drives with coarse times. */
export type FileStamp = { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint };

/** Reads a file's stamp, or undefined when the file or a folder on its path doesn't exist. */
export async function statStamp(file: string): Promise<FileStamp | undefined> {
  try {
    const info = await stat(file, { bigint: true });
    return { dev: info.dev, ino: info.ino, size: info.size, mtimeNs: info.mtimeNs };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

export const sameStamp = (a: FileStamp, b: FileStamp): boolean => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;

/** Freezes `value` and every plain object or array inside it, iteratively so deep trees never overflow the stack. */
export function deepFreeze<T>(value: T): T {
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || typeof item !== "object" || Object.isFrozen(item)) continue;
    Object.freeze(item);
    if (Array.isArray(item)) {
      for (let i = 0; i < item.length; i++) stack.push(item[i]);
    } else {
      for (const child of Object.values(item)) stack.push(child);
    }
  }
  return value;
}

type Entry<V> = { stamp: FileStamp; value: V; timer?: ReturnType<typeof setTimeout> };

/**
 * A bounded LRU cache kept on `globalThis`, keyed by file path and validated against `stat()` taken
 * BEFORE reading so a write during a read invalidates on the next check. Errors and missing files are
 * never cached, and cached objects are frozen by default so callers can't mutate shared state.
 * Pass `idleMs` for large caches so unused entries drop automatically and free memory.
 */
export function fileCache<V>(symbol: string, max: number, { idleMs }: { idleMs?: number } = {}) {
  const key = Symbol.for(symbol);
  const map = (): Map<string, Entry<V>> => {
    const store = globalThis as { [key: symbol]: Map<string, Entry<V>> | undefined };
    store[key] ??= new Map();
    return store[key];
  };

  const drop = (entries: Map<string, Entry<V>>, file: string) => {
    const existing = entries.get(file);
    if (!existing) return;
    if (existing.timer) clearTimeout(existing.timer);
    entries.delete(file);
  };

  const arm = (entries: Map<string, Entry<V>>, file: string, entry: Entry<V>) => {
    if (entry.timer) clearTimeout(entry.timer);
    if (idleMs === undefined) return;
    entry.timer = setTimeout(() => drop(entries, file), idleMs);
    entry.timer.unref();
  };

  return {
    async read(file: string, load: () => Promise<V | undefined>, { freeze = true }: { freeze?: boolean } = {}): Promise<V | undefined> {
      const entries = map();
      const stamp = await statStamp(file);
      if (!stamp) {
        drop(entries, file);
        return undefined;
      }
      const hit = entries.get(file);
      if (hit && sameStamp(hit.stamp, stamp)) {
        entries.delete(file);
        entries.set(file, hit);
        arm(entries, file, hit);
        return hit.value;
      }
      let value: V | undefined;
      try {
        value = await load();
      } catch (error) {
        drop(entries, file);
        throw error;
      }
      if (value === undefined) {
        drop(entries, file);
        return undefined;
      }
      const stored = freeze ? deepFreeze(value) : value;
      drop(entries, file);
      while (entries.size >= max) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        drop(entries, oldest);
      }
      const entry: Entry<V> = { stamp, value: stored };
      arm(entries, file, entry);
      entries.set(file, entry);
      return stored;
    },
    delete(file: string): void {
      drop(map(), file);
    },
    clear(): void {
      const entries = map();
      for (const file of [...entries.keys()]) drop(entries, file);
    },
  };
}
