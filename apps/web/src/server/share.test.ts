import { EMPTY_MOTION, placedBy, ShareRequest, USUAL_SHARE } from "@kinemate/schema";
import { ModelNotReadyError, type OpenedMachine } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  stamp: "s1",
  opens: 0,
  pathsCalls: 0,
  failNext: false,
  target: 5,
  hold: null as null | { promise: Promise<void>; release: () => void },
}));

vi.mock("@kinemate/workspace", async (original) => {
  const actual = await original<typeof import("@kinemate/workspace")>();
  return {
    ...actual,
    moduleFilesStamp: vi.fn(async () => state.stamp),
    openMachine: vi.fn(async (): Promise<OpenedMachine> => {
      state.opens++;
      if (state.hold) await state.hold.promise;
      if (state.failNext) {
        state.failNext = false;
        throw new ModelNotReadyError();
      }
      return {
        name: "Infeed",
        revision: "rev01",
        machine: { motion: { ...EMPTY_MOTION, target: state.target }, look: { format: 1 }, placement: { format: 1 } },
        placement: placedBy({}, "z"),
        fasteners: [],
        model: new Uint8Array([1, 2, 3]),
      };
    }),
  };
});

vi.mock("@kinemate/share", async (original) => {
  const actual = await original<typeof import("@kinemate/share")>();
  return {
    ...actual,
    pathsIn: vi.fn(async () => {
      state.pathsCalls++;
      return ["Unit/Part:1"];
    }),
  };
});

const { previewShare, saveShare, shareSize } = await import("./share");

const request = ShareRequest.parse({ version: null, opens: null, leaveOut: [], choices: USUAL_SHARE });
const mod = { root: "/tmp/share-test", moduleId: "infeed" };

beforeEach(() => {
  state.stamp = `s-${Math.random()}`;
  state.opens = 0;
  state.pathsCalls = 0;
  state.failNext = false;
  state.target = 5;
  state.hold = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("share open cache", () => {
  it("coalesces concurrent opens and reuses cached model and part paths while the module stamp matches", async () => {
    let release!: () => void;
    state.hold = { promise: new Promise<void>((resolve) => (release = resolve)), release };
    const first = previewShare(mod, request);
    const second = previewShare(mod, request);
    // Let both reach openMachine before releasing the in-flight promise.
    await Promise.resolve();
    await Promise.resolve();
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(a.machine).toBe(b.machine);
    expect(state.opens).toBe(1);
    expect(state.pathsCalls).toBe(1);

    // Subsequent call with the same stamp reuses cache.
    await previewShare(mod, request);
    expect(state.opens).toBe(1);
    expect(state.pathsCalls).toBe(1);

    // Changing the module stamp invalidates immediately.
    state.stamp = "s-changed";
    state.target = 9;
    const updated = await previewShare(mod, request);
    expect(state.opens).toBe(2);
    expect(updated.machine).not.toBe(a.machine);
  });

  it("makes no file when the chosen cycle was deleted since, and the preview says which cycles there are", async () => {
    const asked = { ...request, cycle: "c2" };
    const { signal } = new AbortController();
    await expect(saveShare(mod, asked, "Infeed", signal)).rejects.toMatchObject({ code: "CYCLE_GONE" });
    await expect(shareSize(mod, asked, signal)).rejects.toMatchObject({ code: "CYCLE_GONE" });
    expect(await previewShare(mod, asked)).toMatchObject({ cycles: [{ id: "c1" }], playback: { motion: null }, film: { playback: { motion: null } } });
  });

  it("never caches a failed open and frees entries after the post-open idle TTL", async () => {
    state.failNext = true;
    await expect(previewShare(mod, request)).rejects.toBeInstanceOf(ModelNotReadyError);
    expect(state.opens).toBe(1);

    // Next call retries cleanly instead of replaying the failure.
    vi.useFakeTimers();
    await previewShare(mod, request);
    expect(state.opens).toBe(2);

    // Still cached before TTL expires, dropped after 10 s.
    vi.advanceTimersByTime(5_000);
    await previewShare(mod, request);
    expect(state.opens).toBe(2);

    vi.advanceTimersByTime(10_001);
    await previewShare(mod, request);
    expect(state.opens).toBe(3);
  });

  it("starts the 10 s idle timer only after open completes, so a slow open is still cached", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    state.hold = { promise: new Promise<void>((resolve) => (release = resolve)), release };
    const slow = previewShare(mod, request);
    await vi.advanceTimersByTimeAsync(12_000);
    release();
    await slow;
    expect(state.opens).toBe(1);

    // 5 s after open finished (17 s after start): still cached because the timer started on completion.
    vi.advanceTimersByTime(5_000);
    await previewShare(mod, request);
    expect(state.opens).toBe(1);
  });
});
