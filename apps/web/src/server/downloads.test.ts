import { beforeEach, expect, it, vi } from "vitest";
import { downloadsOf } from "./downloads";

// How a download starts, stops and starts again. What it fetches is tested where it is fetched.

const downloads = downloadsOf("test");
/** Each download that started, oldest first. One that is cancelled ends only when its test says so, as one that still cleans up. */
let started: { signal: AbortSignal; onProgress: (done: number) => void; done: () => void; fails: (error: Error) => void }[];
const download = (options: { signal: AbortSignal; onProgress: (done: number) => void }) => new Promise<void>((done, fails) => void started.push({ ...options, done, fails }));
beforeEach(() => {
  started = [];
  return () => void downloads.cancel("a");
});
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

it("starts a download once, however often it is asked", () => {
  downloads.start("a", download);
  downloads.start("a", download);
  expect(started).toHaveLength(1);
});

it("downloads again right after Cancel, while the one before still cleans up", async () => {
  downloads.start("a", download);
  started[0].onProgress(50);
  expect(downloads.cancel("a")).toBe(true);
  expect(started[0].signal.aborted).toBe(true);
  expect(downloads.done("a")).toBeNull();

  downloads.start("a", download);
  expect(started).toHaveLength(2);
  started[1].onProgress(10);
  // The end of the one before changes nothing of the new one.
  started[0].fails(new Error("cancelled"));
  await settle();
  expect(downloads.done("a")).toBe(10);
  expect(downloads.problem("a")).toBeUndefined();

  started[1].done();
  await settle();
  expect(downloads.done("a")).toBeNull();
});

it("says why a download failed, until the next one starts", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  downloads.start("a", download);
  started[0].fails(new Error("broken"));
  await settle();
  expect(downloads.problem("a")).toBeDefined();
  downloads.start("a", download);
  expect(downloads.problem("a")).toBeUndefined();
});
