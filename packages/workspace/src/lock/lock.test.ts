import { randomUUID } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, symlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { HeartbeatFile, type LeftLock, PlacementFile, type LockFile, type LockState, type Person } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LockHeldError, LockLostError, ModuleNotFoundError } from "../errors.ts";
import { exists } from "../fs/exists.ts";
import { readJson } from "../fs/read-json.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { modulePaths } from "../paths.ts";
import { currentPerson } from "../person.ts";
import { tempFolder } from "../test-helpers.ts";
import { startHeartbeat } from "./heartbeat.ts";
import { assertStillMine, type HeldLock, LOCK_TIMING, writeAsBuilder } from "./lock.ts";
import { releaseLock, takeLock, takeOver } from "./take-lock.ts";
import { watchLock } from "./watch-lock.ts";

const TWO_MINUTES = 120_000;
const FAST_BEATS = { ...LOCK_TIMING, beatEvery: 5 };

/**
 * Waits until the heartbeat of `held` beats again. A beat can take far longer than 5 ms, such as on
 * a busy computer or while Windows refuses to replace a file someone is reading, so never wait a
 * fixed time instead.
 */
async function nextBeat(held: HeldLock) {
  const file = modulePaths(held.root, held.moduleId).lockBeat(held.lock.token);
  const beat = async () => (await retryWhileBusy(() => readJson(file, HeartbeatFile)))?.beat;
  const last = await beat();
  while ((await beat()) === last) await sleep(5);
}

let root: string;
beforeEach(async () => {
  root = await tempFolder("lock");
  await Promise.all(["infeed", "gripper"].map((id) => mkdir(modulePaths(root, id).root, { recursive: true })));
});

/** Someone on another computer. The locks in these tests are taken as `currentPerson()`. */
const SOMEONE_ELSE = { user: "Engineer B", computer: "Computer B" };

/** A watcher on a clock that only moves when the test says so. It watches as someone else, unless told it is you. */
function fakeWatch(start = Date.now(), you: Person = SOMEONE_ELSE) {
  let now = start;
  const watch = watchLock(root, "infeed", { clock: () => now, you });
  return { check: watch.check, wait: (ms: number) => (now += ms), start, now: () => now };
}

const staleState = (lock: LockFile, claim = 0) => ({ kind: "theirs-stale", lock, claim }) as const;
const BROKEN = { token: "broken" };

/** `state`, which must be one you may take over. */
function left(state: LockState): LeftLock {
  if (state.kind !== "theirs-stale" && state.kind !== "unknown-stale" && state.kind !== "mine-stopped") throw new Error(`expected a lock you may take over, got ${state.kind}`);
  return state;
}

/** Watches the lock from now on until it has stood still for the stale limit. */
async function watchUntilStale(watch = fakeWatch()): Promise<LeftLock> {
  await watch.check();
  watch.wait(TWO_MINUTES);
  return left(await watch.check());
}

/** What a taker leaves when it dies right after claiming the lock: claim number `claim`, and nothing else. */
const leaveClaim = (lock: LockFile, claim: number) => writeFile(modulePaths(root, "infeed").lockEnding(lock.token, claim), "");
const claimFiles = async () => (await readdir(modulePaths(root, "infeed").lockBeats)).filter((name) => name.includes(".ending"));
const writeLockFile = (text: string) => writeFile(modulePaths(root, "infeed").lock, text);

/** Two takers take over `state` at once. Exactly one wins, and the other is told someone holds it. */
async function expectOneWinner(state: LeftLock) {
  const results = await Promise.allSettled([takeOver(root, "infeed", state), takeOver(root, "infeed", state)]);
  const winners = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  const losers = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
  expect(winners).toHaveLength(1);
  expect(losers[0]).toBeInstanceOf(LockHeldError);
  await expect(assertStillMine(winners[0])).resolves.toBeUndefined();
  return winners[0];
}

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

  // Windows ignores a folder's read-only mark, and root ignores it everywhere.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0).each([
    ["built before", true],
    ["never built", false],
  ])("says you may not write when you start building in a folder you may only read, on a module %s", async (_, before) => {
    const { root: folder } = modulePaths(root, "infeed");
    if (before) await releaseLock(await takeLock(root, "infeed"));
    await chmod(folder, 0o555);
    const failure = await takeLock(root, "infeed").catch((error: Error) => error.message);
    await chmod(folder, 0o755);
    expect(failure).toMatch(/^You don't have the right to read and write/);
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
    expect(await watch.check()).toEqual({ kind: "theirs-alive", lock: builder.lock });
  });

  it("calls a heartbeat stale 2 minutes after it stops, and not one second before", async () => {
    const builder = await takeLock(root, "infeed");
    const heartbeat = startHeartbeat(builder, FAST_BEATS);
    const watch = fakeWatch();
    await watch.check();
    await nextBeat(builder);
    watch.wait(10_000);
    expect((await watch.check()).kind).toBe("theirs-alive");

    // The builder's program stops. This check still sees its last beats, so the limit counts from here.
    await nextBeat(builder);
    await heartbeat.stop();
    watch.wait(10_000);
    expect((await watch.check()).kind).toBe("theirs-alive");
    watch.wait(TWO_MINUTES - 1_000);
    expect((await watch.check()).kind).toBe("theirs-checking");
    watch.wait(1_000);
    expect(await watch.check()).toEqual(staleState(builder.lock));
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
      await nextBeat(builder);
      watch.wait(10_000);
      kinds.push((await watch.check()).kind);
    }
    await heartbeat.stop();
    expect(kinds).toEqual(Array(16).fill("theirs-alive"));
  });
});

describe("a network drive that drops while you build", () => {
  /** Your way to the workspace: a link, as a drive letter is one. Teammates still reach it at `root` while it is gone. */
  let drive: string;
  beforeEach(async () => {
    drive = path.join(await tempFolder("drive"), "Z");
    await symlink(root, drive, "junction");
  });
  const drop = () => rename(drive, `${drive}-away`);
  const comeBack = () => rename(`${drive}-away`, drive);

  it("beats again once the drive is back, so no teammate may take over while you work", async () => {
    const you = await takeLock(drive, "infeed");
    const heartbeat = startHeartbeat(you, FAST_BEATS);
    await nextBeat(you);
    await drop();
    await sleep(50);
    await comeBack();

    const teammate = fakeWatch();
    await teammate.check();
    teammate.wait(TWO_MINUTES);
    // They may take over by now, unless they see a new beat.
    await vi.waitFor(async () => expect((await teammate.check()).kind).toBe("theirs-alive"));
    await heartbeat.stop();
  });

  it("saves nothing while the drive is away, says so, and saves again once it is back", async () => {
    const you = await takeLock(drive, "infeed");
    const file = modulePaths(drive, "infeed").placement;
    await drop();
    await expect(writeAsBuilder(you, file, PlacementFile, { format: 1, up: "z" })).rejects.toMatchObject({ code: "WORKSPACE_AWAY" });
    await expect(watchLock(drive, "infeed").check(you)).rejects.toMatchObject({ code: "WORKSPACE_AWAY" });
    expect(await exists(drive)).toBe(false);

    await comeBack();
    expect((await watchLock(drive, "infeed").check(you)).kind).toBe("mine");
    await writeAsBuilder(you, file, PlacementFile, { format: 1, up: "z" });
    expect(await readJson(file, PlacementFile)).toEqual({ format: 1, up: "z" });
  });

  it("never saves again when a teammate took over while the drive was away, and leaves their lock alone", async () => {
    const you = await takeLock(drive, "infeed");
    const heartbeat = startHeartbeat(you, FAST_BEATS);
    await nextBeat(you);
    await drop();
    // The beat it had started may still land.
    await sleep(50);
    const teammates = await takeOver(root, "infeed", await watchUntilStale(), SOMEONE_ELSE);
    await comeBack();

    await expect(writeAsBuilder(you, modulePaths(drive, "infeed").placement, PlacementFile, { format: 1, up: "z" })).rejects.toBeInstanceOf(LockLostError);
    await expect(assertStillMine(teammates)).resolves.toBeUndefined();
    await heartbeat.stop();
    // Your beats never keep their lock alive.
    expect(await watchUntilStale(fakeWatch(Date.now(), { user: "Engineer C", computer: "Computer C" }))).toEqual(staleState(teammates.lock));
    expect(await exists(modulePaths(root, "infeed").placement)).toBe(false);
  });

  it("counts a module someone deleted as lost, not as away", async () => {
    const you = await takeLock(drive, "infeed");
    await rm(modulePaths(root, "infeed").root, { recursive: true });
    await expect(assertStillMine(you)).rejects.toBeInstanceOf(LockLostError);
    expect((await watchLock(drive, "infeed").check(you)).kind).toBe("free");
  });
});

describe("your own lock from a session that stopped", () => {
  it("can be taken back after one beat's wait, while others still count down to take it over", async () => {
    // Your Kinemate crashed while building: the lock names you, and nothing beats.
    const crashed = await takeLock(root, "infeed");
    const other = fakeWatch();
    expect((await other.check()).kind).toBe("theirs-alive");
    const yours = fakeWatch(Date.now(), currentPerson());
    expect(await yours.check()).toEqual({ kind: "mine-checking", lock: crashed.lock, staleAt: yours.now() + 20_000 });
    yours.wait(20_000);
    const state = await yours.check();
    expect(state).toEqual({ kind: "mine-stopped", lock: crashed.lock, claim: 0 });

    const resumed = await takeOver(root, "infeed", left(state));
    expect(resumed.lock.takenOverFrom).toEqual(currentPerson());
    await expect(assertStillMine(crashed)).rejects.toBeInstanceOf(LockLostError);
    // The other person sees a new lock, so their countdown starts again from the beginning.
    other.wait(TWO_MINUTES);
    expect((await other.check()).kind).toBe("theirs-alive");
  });

  it("lets exactly one win when you take it back as someone else takes it over", async () => {
    for (let round = 0; round < 20; round++) {
      const crashed = await takeLock(root, "infeed");
      const results = await Promise.allSettled([
        takeOver(root, "infeed", { kind: "mine-stopped", lock: crashed.lock, claim: 0 }),
        takeOver(root, "infeed", staleState(crashed.lock), SOMEONE_ELSE),
      ]);
      const winners = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
      expect(winners).toHaveLength(1);
      await releaseLock(winners[0]);
    }
  });

  it("waits like anyone else while someone has claimed it, or while another Kinemate of yours beats", async () => {
    const crashed = await takeLock(root, "infeed");
    await leaveClaim(crashed.lock, 0);
    expect((await fakeWatch(Date.now(), currentPerson()).check()).kind).toBe("theirs-alive");
    await rm(modulePaths(root, "infeed").lockEnding(crashed.lock.token, 0));

    const heartbeat = startHeartbeat(crashed, FAST_BEATS);
    const yours = fakeWatch(Date.now(), currentPerson());
    // Not offered on first sight: it could still be beating.
    expect((await yours.check()).kind).toBe("mine-checking");
    await nextBeat(crashed);
    yours.wait(1_000);
    expect((await yours.check()).kind).toBe("theirs-alive");
    await heartbeat.stop();
    // The last beat may land as it stops.
    await yours.check();
    // Once it stops beating, it is a session that stopped.
    yours.wait(20_000);
    expect((await yours.check()).kind).toBe("mine-stopped");
  });

  it("still counts a lock as yours after you changed your name or picture", async () => {
    await takeLock(root, "infeed", { ...currentPerson(), name: "Old name", picture: { seed: "old", colour: 1 } });
    const yours = fakeWatch(Date.now(), { ...currentPerson(), name: "New name", picture: { seed: "new", colour: 5 } });
    expect((await yours.check()).kind).toBe("mine-checking");
  });

  it("never counts a lock of yours from another computer: that one waits the full stale limit", async () => {
    await takeLock(root, "infeed", { user: currentPerson().user, computer: "Laptop" });
    const yours = fakeWatch(Date.now(), currentPerson());
    expect((await yours.check()).kind).toBe("theirs-alive");
    yours.wait(TWO_MINUTES - 1);
    expect((await yours.check()).kind).toBe("theirs-checking");
  });
});

describe("takeOver", () => {
  it("takes over a stale lock, and the old builder can no longer write or keep the new lock alive", async () => {
    // The old builder's program freezes: no heartbeat.
    const old = await takeLock(root, "infeed");
    const taken = await takeOver(root, "infeed", await watchUntilStale());
    expect(taken.lock.takenOverFrom).toEqual(old.lock.builder);
    await expect(assertStillMine(old)).rejects.toBeInstanceOf(LockLostError);
    await expect(assertStillMine(taken)).resolves.toBeUndefined();

    // The old program wakes up and beats again. The new lock has no heartbeat of its own, so a
    // watcher must still see it go stale: the old beats never count for it.
    const lockText = await readFile(modulePaths(root, "infeed").lock, "utf8");
    const zombie = startHeartbeat(old, FAST_BEATS);
    const other = fakeWatch();
    await other.check();
    // Stopping waits for the beat it has started, so the old program has had its go.
    await zombie.stop();
    other.wait(TWO_MINUTES);
    expect(await other.check()).toEqual(staleState(taken.lock));
    expect(await readFile(modulePaths(root, "infeed").lock, "utf8")).toBe(lockText);
  });

  it("never lets the old builder save over a file once someone took over, and leaves no temporary file", async () => {
    const old = await takeLock(root, "infeed");
    const file = modulePaths(root, "infeed").placement;
    await writeAsBuilder(old, file, PlacementFile, { format: 1, up: "z" });
    const saved = await readFile(file, "utf8");
    const taken = await takeOver(root, "infeed", await watchUntilStale());
    await writeAsBuilder(taken, file, PlacementFile, { format: 1, up: "y" });
    const theirs = await readFile(file, "utf8");
    expect(theirs).not.toBe(saved);

    await expect(writeAsBuilder(old, file, PlacementFile, { format: 1, up: "z" })).rejects.toBeInstanceOf(LockLostError);
    expect(await readFile(file, "utf8")).toBe(theirs);
    expect((await readdir(modulePaths(root, "infeed").root)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("lets exactly one of two people win when both take over the same stale lock at once", async () => {
    for (let round = 0; round < 20; round++) {
      const old = await takeLock(root, "infeed");
      await releaseLock(await expectOneWinner(staleState(old.lock)));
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

describe("a claim left by a taker that died", () => {
  it("waits the stale limit from when it first sees the claim, then lets the next claim in and clears every claim", async () => {
    const old = await takeLock(root, "infeed");
    const watch = fakeWatch();
    expect(await watchUntilStale(watch)).toEqual(staleState(old.lock));

    await leaveClaim(old.lock, 0);
    expect(await watch.check()).toEqual({ kind: "theirs-checking", lock: old.lock, staleAt: watch.now() + TWO_MINUTES });
    watch.wait(TWO_MINUTES - 1);
    expect((await watch.check()).kind).toBe("theirs-checking");
    watch.wait(1);
    const state = await watch.check();
    expect(state).toEqual(staleState(old.lock, 1));

    const taken = await takeOver(root, "infeed", left(state));
    expect(taken.lock.takenOverFrom).toEqual(old.lock.builder);
    await expect(assertStillMine(taken)).resolves.toBeUndefined();
    expect(await claimFiles()).toEqual([]);
  });

  it("never lets anyone past a claim younger than the stale limit", async () => {
    const old = await takeLock(root, "infeed");
    const watch = fakeWatch();
    const before = await watchUntilStale(watch);

    // Someone else made claim 0 a moment ago, and is still ending the lock.
    await leaveClaim(old.lock, 0);
    await watch.check();
    watch.wait(TWO_MINUTES - 1);
    expect((await watch.check()).kind).toBe("theirs-checking");
    await expect(takeOver(root, "infeed", before)).rejects.toMatchObject({ code: "LOCK_HELD", lock: old.lock });
    await expect(takeLock(root, "infeed")).rejects.toMatchObject({ code: "LOCK_HELD", lock: old.lock });
  });

  it("lets exactly one of two takers past a dead claim at once", async () => {
    for (let round = 0; round < 20; round++) {
      const old = await takeLock(root, "infeed");
      await leaveClaim(old.lock, 0);
      await releaseLock(await expectOneWinner(staleState(old.lock, 1)));
      expect(await claimFiles()).toEqual([]);
    }
  });

  it("never lets a release end a lock someone has claimed: the lock goes stale instead", async () => {
    const holder = await takeLock(root, "infeed");
    await leaveClaim(holder.lock, 0);
    await releaseLock(holder);
    await expect(takeLock(root, "infeed")).rejects.toMatchObject({ code: "LOCK_HELD", lock: holder.lock });

    const taken = await takeOver(root, "infeed", await watchUntilStale());
    await expect(assertStillMine(taken)).resolves.toBeUndefined();
  });
});

describe("a broken heartbeat", () => {
  it.each([
    ["an empty", ""],
    ["a garbled", '{ "format": 1, "be'],
  ])("counts %s heartbeat as none, so it shows who builds and lets others take over after the stale limit", async (_, text) => {
    // The builder's computer lost power while it beat.
    const old = await takeLock(root, "infeed");
    await writeFile(modulePaths(root, "infeed").lockBeat(old.lock.token), text);
    const watch = fakeWatch();
    expect(await watch.check()).toEqual({ kind: "theirs-alive", lock: old.lock });
    watch.wait(TWO_MINUTES);
    const taken = await takeOver(root, "infeed", left(await watch.check()));
    await expect(assertStillMine(taken)).resolves.toBeUndefined();
  });

  it("never calls a builder stopped because their newer Kinemate beats in another shape", async () => {
    const newer = await takeLock(root, "infeed");
    await writeFile(modulePaths(root, "infeed").lockBeat(newer.lock.token), JSON.stringify({ format: 2, beat: 7 }));
    await expect(watchUntilStale()).rejects.toMatchObject({ code: "NEWER_FORMAT" });
  });
});

describe("a broken lock.json", () => {
  it.each([
    ["an empty", ""],
    ["a garbled", '{ "format": 1, "tok'],
  ])("counts %s lock.json as someone unknown building, until the stale limit lets you take over", async (_, text) => {
    await writeLockFile(text);
    const watch = fakeWatch();
    expect(await watch.check()).toEqual({ kind: "unknown-checking", lock: BROKEN, staleAt: watch.start + TWO_MINUTES });
    await expect(takeLock(root, "infeed")).rejects.toMatchObject({ code: "LOCK_HELD", lock: BROKEN });
    watch.wait(TWO_MINUTES - 1);
    expect((await watch.check()).kind).toBe("unknown-checking");
    watch.wait(1);
    const state = await watch.check();
    expect(state).toEqual({ kind: "unknown-stale", lock: BROKEN, claim: 0 });

    const taken = await takeOver(root, "infeed", left(state));
    expect(taken.lock.takenOverFrom).toBeNull();
    await expect(assertStillMine(taken)).resolves.toBeUndefined();
  });

  it("starts the stale limit again whenever lock.json turns readable or breaks anew", async () => {
    await writeLockFile("");
    const watch = fakeWatch();
    await watch.check();
    watch.wait(TWO_MINUTES - 1);

    // The program that made lock.json fills it in after all.
    const filled: LockFile = { format: 1, token: randomUUID(), builder: currentPerson(), since: new Date().toISOString(), takenOverFrom: null };
    await writeLockFile(JSON.stringify(filled));
    expect(await watch.check()).toEqual({ kind: "theirs-alive", lock: filled });
    watch.wait(1);
    expect((await watch.check()).kind).toBe("theirs-alive");

    await writeLockFile("");
    expect(await watch.check()).toEqual({ kind: "unknown-checking", lock: BROKEN, staleAt: watch.now() + TWO_MINUTES });
  });

  it("never counts the time it saw an old broken lock.json toward a new one", async () => {
    const file = modulePaths(root, "infeed").lock;
    const hour = 3_600_000;
    await writeLockFile("");
    await utimes(file, new Date(Date.now() - hour), new Date(Date.now() - hour));
    const watch = fakeWatch();
    await watch.check();
    // Nobody looks for an hour. Its maker fills lock.json in after all and lets go, then someone else's breaks.
    watch.wait(hour);
    await rm(file);
    await writeLockFile("");
    expect(await watch.check()).toEqual({ kind: "unknown-checking", lock: BROKEN, staleAt: watch.now() + TWO_MINUTES });
  });

  it("never lets a late taker of one broken lock.json end a later one", async () => {
    await writeLockFile("");
    const late = await watchUntilStale();
    await releaseLock(await takeOver(root, "infeed", late));

    // Someone is making lock.json again, and it reads as empty for now.
    await writeLockFile("");
    await expect(takeOver(root, "infeed", late)).rejects.toMatchObject({ code: "LOCK_HELD", lock: BROKEN });

    // A new broken lock.json goes stale like any other, then lets a taker in.
    const taken = await takeOver(root, "infeed", await watchUntilStale());
    await expect(assertStillMine(taken)).resolves.toBeUndefined();
  });
});
