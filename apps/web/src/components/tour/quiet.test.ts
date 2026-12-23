import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The page's own events, as `quiet` hears them. */
let heard: Record<string, () => void>;
let quiet: typeof import("./quiet");

beforeEach(async () => {
  vi.useFakeTimers();
  heard = {};
  vi.stubGlobal("window", { addEventListener: (kind: string, run: () => void) => (heard[kind] = run) });
  vi.resetModules();
  quiet = await import("./quiet");
  // Long after the page opened.
  vi.advanceTimersByTime(5000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Plays the cycle for `ms`, as the playhead tells it each frame. */
function play(ms: number) {
  for (let at = 0; at < ms; at += 20) {
    quiet.stir();
    vi.advanceTimersByTime(20);
  }
}

it("runs work at once on a still page, and never while you hold or scroll", () => {
  const run = vi.fn();
  quiet.whenQuiet(run);
  vi.advanceTimersByTime(1);
  expect(run).toHaveBeenCalledTimes(1);

  quiet.whenQuiet(run);
  heard.pointerdown!();
  vi.advanceTimersByTime(3000);
  expect(run).toHaveBeenCalledTimes(1);
  heard.pointerup!();
  vi.advanceTimersByTime(300);
  heard.wheel!();
  vi.advanceTimersByTime(300);
  expect(run).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(600);
  expect(run).toHaveBeenCalledTimes(2);
});

it("waits while the cycle plays, unless the work may go then too", () => {
  const [waits, goes] = [vi.fn(), vi.fn()];
  quiet.stir();
  quiet.whenQuiet(waits);
  quiet.whenQuiet(goes, { alsoMoving: true });
  play(2000);
  expect(goes).toHaveBeenCalledTimes(1);
  expect(waits).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(waits).toHaveBeenCalledTimes(1);
});

it("leaves the page to itself for four times as long as a piece of work took, while the cycle plays", () => {
  const ran: number[] = [];
  const work = () => {
    ran.push(performance.now());
    // The work takes 100 ms.
    vi.setSystemTime(Date.now() + 100);
    vi.advanceTimersByTime(100);
    quiet.whenQuiet(work, { alsoMoving: true });
  };
  quiet.stir();
  quiet.whenQuiet(work, { alsoMoving: true });
  play(2000);
  expect(ran.length).toBeGreaterThan(2);
  for (const [at, time] of ran.entries()) if (at > 0) expect(time - ran[at - 1]!).toBeGreaterThanOrEqual(500);
});

it("calls work off", () => {
  const run = vi.fn();
  quiet.whenQuiet(run)();
  vi.advanceTimersByTime(3000);
  expect(run).not.toHaveBeenCalled();
});
