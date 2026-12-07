import { mkdir, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import type { LockFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { LockHeldError, LockLostError, ModuleNotFoundError } from "../errors.ts";
import { exists } from "../fs/exists.ts";
import { modulePaths } from "../paths.ts";
import { currentPerson } from "../person.ts";
import { tempFolder } from "../test-helpers.ts";
import { startHeartbeat } from "./heartbeat.ts";
import { assertStillMine, LOCK_TIMING } from "./lock.ts";
import { releaseLock, takeLock, takeOver } from "./take-lock.ts";
import { watchLock } from "./watch-lock.ts";

const TWO_MINUTES = 120_000;
// The test heartbeat beats every 5 ms, so a pause of 30 ms holds a few beats.
const FAST_BEATS = { ...LOCK_TIMING, beatEvery: 5 };
const nextBeats = () => sleep(30);

let root: string;
beforeEach(async () => {
  root = await tempFolder("lock");
  await Promise.all(["infeed", "gripper"].map((id) => mkdir(modulePaths(root, id).root, { recursive: true })));
});

/** A watcher on a clock that only moves when the test says so. */
function fakeWatch(start = Date.now()) {
  let now = start;
  const watch = watchLock(root, "infeed", { clock: () => now });
  return { check: watch.check, wait: (ms: number) => (now += ms), start };
}

const staleState = (lock: LockFile) => ({ kind: "theirs-stale", lock }) as const;

describe("takeLock and releaseLock", () => {
  it("refuses a second builder while the first one is building, and names the first", async () => {
    const builder = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(builder, FAST_BEATS);
    const error = await takeLock(root, "infeed").catch((caught: unknown) => caught);
    await heartbeat.stop();
    expect(error).toBeInstanceOf(LockHeldError);
    expect((error as LockHeldError).lock).toEqual(builder.lock);
    expect(builder.lock.builder).toEqual(currentPerson());
  });

  it("lets someone else build after a release", async () => {
    const first = await takeLock(root, "infeed");
    await releaseLock(first);
    const second = await takeLock(root, "infeed");
    await expect(assertStillMine(second)).resolves.toBeUndefined();
    await expect(assertStillMine(first)).rejects.toBeInstanceOf(LockLostError);
  });

  it("never lets building the Infeed block the Gripper", async () => {
    const infeed = await takeLock(root, "infeed");
    const gripper = await takeLock(root, "gripper");
    await expect(assertStillMine(infeed)).resolves.toBeUndefined();
    await expect(assertStillMine(gripper)).resolves.toBeUndefined();
  });

  it("refuses a module that is gone, and makes no folder for it", async () => {
    await expect(takeLock(root, "labeller")).rejects.toBeInstanceOf(ModuleNotFoundError);
    expect(await exists(modulePaths(root, "labeller").root)).toBe(false);
  });
});

describe("watchLock", () => {
  it("says free, mine for the builder, and theirs for everyone else", async () => {
    const watch = fakeWatch();
    expect(await watch.check()).toEqual({ kind: "free" });
    const builder = await takeLock(root, "infeed");
    expect(await watch.check(builder)).toEqual({ kind: "mine", lock: builder.lock });
    expect(await watch.check()).toEqual({ kind: "theirs-checking", lock: builder.lock, staleAt: watch.start + TWO_MINUTES });
  });

  it("calls a heartbeat stale 2 minutes after it stops, and not one second before", async () => {
    const builder = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(builder, FAST_BEATS);
    const watch = fakeWatch();
    await watch.check();
    await nextBeats();
    watch.wait(10_000);
    expect((await watch.check()).kind).toBe("theirs-alive");

    // The builder's program stops. This check still sees its last beats, so the limit counts from here.
    await nextBeats();
    await heartbeat.stop();
    watch.wait(10_000);
    expect((await watch.check()).kind).toBe("theirs-alive");
    watch.wait(TWO_MINUTES - 1_000);
    expect((await watch.check()).kind).toBe("theirs-checking");
    watch.wait(1_000);
    expect(await watch.check()).toEqual({ kind: "theirs-stale", lock: builder.lock });
  });

  it.each([
    ["ahead of", 5 * 60_000],
    ["behind", -5 * 60_000],
  ])("never calls a live builder stale when the watcher's clock is 5 minutes %s the builder's", async (_, skew) => {
    const builder = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(builder, FAST_BEATS);
    const watch = fakeWatch(Date.now() + skew);
    const kinds = [(await watch.check()).kind];
    // Longer than the stale limit, one check every 10 seconds.
    for (let check = 0; check < 15; check++) {
      await nextBeats();
      watch.wait(10_000);
      kinds.push((await watch.check()).kind);
    }
    await heartbeat.stop();
    expect(kinds).toEqual(["theirs-checking", ...Array(15).fill("theirs-alive")]);
  });
});

describe("takeOver", () => {
  it("takes over a stale lock, and the old builder can no longer write or keep the new lock alive", async () => {
    // The old builder's program freezes: no heartbeat.
    const old = await takeLock(root, "infeed");
    const watch = fakeWatch();
    await watch.check();
    watch.wait(TWO_MINUTES);
    const stale = await watch.check();
    if (stale.kind !== "theirs-stale") throw new Error(`expected a stale lock, got ${stale.kind}`);

    const taken = await takeOver(root, "infeed", stale);
    expect(taken.lock.takenOverFrom).toEqual(old.lock.builder);
    await expect(assertStillMine(old)).rejects.toBeInstanceOf(LockLostError);
    await expect(assertStillMine(taken)).resolves.toBeUndefined();

    // The old program wakes up and beats again. The new lock has no heartbeat of its own, so a
    // watcher must still see it go stale: the old beats never count for it.
    const lockText = await readFile(modulePaths(root, "infeed").lock, "utf8");
    const zombie = startHeartbeat(old, FAST_BEATS);
    const other = fakeWatch();
    await other.check();
    await nextBeats();
    other.wait(TWO_MINUTES);
    expect(await other.check()).toEqual({ kind: "theirs-stale", lock: taken.lock });
    expect(await readFile(modulePaths(root, "infeed").lock, "utf8")).toBe(lockText);
    await zombie.stop();
  });

  it("lets exactly one of two people win when both take over the same stale lock at once", async () => {
    for (let round = 0; round < 20; round++) {
      const old = await takeLock(root, "infeed");
      const results = await Promise.allSettled([takeOver(root, "infeed", staleState(old.lock)), takeOver(root, "infeed", staleState(old.lock))]);
      const winners = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
      const losers = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
      expect(winners).toHaveLength(1);
      expect(losers[0]).toBeInstanceOf(LockHeldError);
      await expect(assertStillMine(winners[0])).resolves.toBeUndefined();
      await releaseLock(winners[0]);
    }
  });

  it("never replaces a fresh lock that someone made after the stale one", async () => {
    const old = await takeLock(root, "infeed");
    const first = await takeOver(root, "infeed", staleState(old.lock));
    const late = () => takeOver(root, "infeed", staleState(old.lock));
    await expect(late()).rejects.toMatchObject({ code: "LOCK_HELD", lock: first.lock });

    await releaseLock(first);
    const fresh = await takeLock(root, "infeed");
    await expect(late()).rejects.toMatchObject({ code: "LOCK_HELD", lock: fresh.lock });
    await expect(assertStillMine(fresh)).resolves.toBeUndefined();
  });

  it("never lets a release delete the lock of someone taking over at the same moment", async () => {
    // Starting the release 0 to 4 ms after the takeover meets the takeover at each of its steps.
    for (let round = 0; round < 20; round++) {
      const old = await takeLock(root, "infeed");
      const release = sleep(round % 5).then(() => releaseLock(old));
      const [taken] = await Promise.allSettled([takeOver(root, "infeed", staleState(old.lock)), release]);
      await expect(assertStillMine(old)).rejects.toBeInstanceOf(LockLostError);
      // The taker either won, or saw the old lock just before it went and was refused.
      if (taken.status === "rejected") {
        expect(taken.reason).toBeInstanceOf(LockHeldError);
        continue;
      }
      await expect(assertStillMine(taken.value)).resolves.toBeUndefined();
      await releaseLock(taken.value);
    }
  });
});
