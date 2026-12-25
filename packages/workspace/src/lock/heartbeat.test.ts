import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A slow disk for heartbeats only: each beat waits this long before it is written. `before` runs once, right before a beat first touches the disk.
const disk = vi.hoisted(() => ({ beatDelayMs: 0, before: undefined as undefined | (() => Promise<void>) }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const touched = async (target: string) => {
    if (!target.includes("lock-beats")) return;
    const { before } = disk;
    disk.before = undefined;
    await before?.();
  };
  return {
    ...real,
    mkdir: async (...args: Parameters<typeof real.mkdir>) => {
      await touched(String(args[0]));
      return real.mkdir(...args);
    },
    writeFile: async (...args: Parameters<typeof real.writeFile>) => {
      const file = String(args[0]);
      await touched(file);
      if (file.includes("lock-beats") && file.endsWith(".tmp")) await sleep(disk.beatDelayMs);
      return real.writeFile(...args);
    },
  };
});

const { modulePaths } = await import("../paths.ts");
const { tempFolder, tree } = await import("../test-helpers.ts");
const { startHeartbeat } = await import("./heartbeat.ts");
const { assertStillMine } = await import("./lock.ts");
const { takeLock, takeOver } = await import("./take-lock.ts");
const { watchLock } = await import("./watch-lock.ts");

let root: string;
beforeEach(async () => {
  root = await tempFolder("beat");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
});
afterEach(() => {
  disk.beatDelayMs = 0;
  disk.before = undefined;
});

describe("startHeartbeat on a slow disk", () => {
  it("beats in the background, so a request never waits for a beat", async () => {
    disk.beatDelayMs = 300;
    const held = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(held);
    await sleep(20);

    // A beat is now waiting on the disk. A request checks the lock before it writes.
    const started = performance.now();
    await assertStillMine(held);
    const waited = performance.now() - started;
    await heartbeat.stop();
    expect(waited).toBeLessThan(50);
  });

  it("never lets a beat that lands after a takeover keep the new lock alive", async () => {
    disk.beatDelayMs = 200;
    const old = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(old);
    // The first beat has checked that the lock is still its own, and now waits on the disk.
    await sleep(20);
    const taken = await takeOver(root, "infeed", { kind: "theirs-stale", lock: old.lock, claim: 0 });

    let now = Date.now();
    const watch = watchLock(root, "infeed", { clock: () => now, you: { user: "Engineer B", computer: "Computer B" } });
    await watch.check();
    // Waits for the late beat to land.
    await heartbeat.stop();
    now += 120_000;
    expect(await watch.check()).toEqual({ kind: "theirs-stale", lock: taken.lock, claim: 0 });
  });

  it("never brings back a part of a module that is deleted while a beat waits on the disk", async () => {
    const held = await takeLock(root, "infeed");
    disk.before = () => rm(modulePaths(root, "infeed").root, { recursive: true });
    const heartbeat = startHeartbeat(held);
    // Stopping waits for the beat it has started.
    await heartbeat.stop();
    expect(await tree(path.join(root, "modules"))).toEqual([]);
  });
});
