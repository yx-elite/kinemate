import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tempFolder } from "../test-helpers.ts";
import { fileCache } from "./file-cache.ts";

afterEach(() => {
  vi.useRealTimers();
});

describe("fileCache", () => {
  it("takes the file stamp BEFORE reading, so a write during a read is never served stale", async () => {
    const dir = await tempFolder("file-cache");
    const file = path.join(dir, "data.json");
    await writeFile(file, '{"v":1}');
    const cache = fileCache<{ v: number }>("kinemate.test.fileCache.race", 4);
    cache.clear();

    let calls = 0;
    const first = await cache.read(file, async () => {
      calls++;
      // Simulate another process replacing the file while this read is in flight.
      await writeFile(file, '{"v":2,"longer":true}');
      return { v: 1 };
    });
    expect(first).toEqual({ v: 1 });
    expect(Object.isFrozen(first)).toBe(true);
    expect(calls).toBe(1);

    // Because the stamp was captured before the write, the next read must miss and reload.
    const second = await cache.read(file, async () => {
      calls++;
      return { v: 2 };
    });
    expect(second).toEqual({ v: 2 });
    expect(calls).toBe(2);
  });

  it("evicts the least recently used entry when full and never caches errors", async () => {
    const dir = await tempFolder("file-cache-lru");
    const [a, b, c] = ["a.json", "b.json", "c.json"].map((name) => path.join(dir, name));
    for (const file of [a, b, c]) await writeFile(file, "{}");
    const cache = fileCache<{ name: string }>("kinemate.test.fileCache.lru", 2);
    cache.clear();

    const loads: string[] = [];
    const read = (file: string, name: string) =>
      cache.read(file, async () => {
        loads.push(name);
        return { name };
      });

    await read(a, "a");
    await read(b, "b");
    // Touch a so b becomes least recently used.
    await read(a, "a");
    await read(c, "c");
    await read(a, "a");
    await read(b, "b");
    expect(loads).toEqual(["a", "b", "c", "b"]);

    // Errors must never be cached (c was just evicted by b, so reading c runs load).
    await expect(
      cache.read(c, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(read(c, "c-recovered")).resolves.toEqual({ name: "c-recovered" });
  });

  it("expires idle entries after idleMs and resets the timer on hit", async () => {
    const dir = await tempFolder("file-cache-ttl");
    const file = path.join(dir, "big.json");
    await writeFile(file, "{}");
    vi.useFakeTimers();
    const cache = fileCache<{ n: number }>("kinemate.test.fileCache.ttl", 4, { idleMs: 1_000 });
    cache.clear();

    let loads = 0;
    const load = () => cache.read(file, async () => ({ n: ++loads }));
    expect(await load()).toEqual({ n: 1 });
    vi.advanceTimersByTime(700);
    // Hit resets the idle timer.
    expect(await load()).toEqual({ n: 1 });
    vi.advanceTimersByTime(700);
    expect(await load()).toEqual({ n: 1 });
    vi.advanceTimersByTime(1_001);
    expect(await load()).toEqual({ n: 2 });
  });
});
