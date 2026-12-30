import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { followNews } from "./follow-news";

// The page these run on is a stand-in: only whether it shows. The locks between windows are Node's own, which work as a browser's do.

const page = Object.assign(new EventTarget(), { hidden: false });
const show = (shown: boolean) => {
  page.hidden = !shown;
  page.dispatchEvent(new Event("visibilitychange"));
};

/** A window that follows the helper: what it asked, and a question the helper holds until `news` or until the window gives it up. */
function openWindow() {
  /** Whether each question was one to hold. */
  const asked: boolean[] = [];
  const stop = new AbortController();
  let answer: (() => void) | undefined;
  const ask = (wait: boolean, signal: AbortSignal) => {
    asked.push(wait);
    if (!wait) return Promise.resolve({});
    return new Promise<object>((resolve, reject) => {
      answer = () => resolve({});
      signal.addEventListener("abort", () => reject(new Error("given up")));
    }).finally(() => (answer = undefined));
  };
  const heard = vi.fn(() => true);
  const over = followNews(ask, heard, stop.signal);
  return {
    asked,
    heard,
    news: () => answer?.(),
    holds: () => answer !== undefined,
    stop: () => {
      stop.abort();
      return over;
    },
  };
}

let windows: ReturnType<typeof openWindow>[];
const open = () => {
  const one = openWindow();
  windows.push(one);
  return one;
};
const holding = () => windows.filter((one) => one.holds());

beforeEach(() => {
  windows = [];
  page.hidden = false;
  vi.stubGlobal("document", page);
});
afterEach(async () => {
  await Promise.all(windows.map((one) => one.stop()));
  vi.unstubAllGlobals();
});

test("asks at once, then lets the helper hold the question until there is news", async () => {
  const one = open();
  await vi.waitFor(() => expect(one.holds()).toBe(true));
  expect(one.asked).toEqual([false, true]);
  one.news();
  await vi.waitFor(() => expect(one.asked).toEqual([false, true, true]));
  expect(one.heard).toHaveBeenCalledTimes(2);
});

test("of many windows only three hold a connection, and the others still hear the news", async () => {
  for (let at = 0; at < 7; at += 1) open();
  await vi.waitFor(() => expect(holding()).toHaveLength(3));
  // The others ask again and again, and are answered at once each time.
  const others = windows.filter((one) => !one.holds());
  await vi.waitFor(() => expect(others.every((one) => one.heard.mock.calls.length >= 2)).toBe(true), { timeout: 4_000 });
  expect(others.every((one) => !one.asked.includes(true))).toBe(true);
  expect(holding()).toHaveLength(3);
});

test("a window that closes leaves its place to another", async () => {
  for (let at = 0; at < 4; at += 1) open();
  await vi.waitFor(() => expect(holding()).toHaveLength(3));
  const late = windows.find((one) => !one.holds())!;
  await holding()[0].stop();
  await vi.waitFor(() => expect(late.holds()).toBe(true), { timeout: 4_000 });
});

test("a hidden window gives its connection back at once, and asks at once when it shows again", async () => {
  const one = open();
  await vi.waitFor(() => expect(one.holds()).toBe(true));
  show(false);
  await vi.waitFor(() => expect(one.holds()).toBe(false));
  const before = one.asked.length;
  show(true);
  await vi.waitFor(() => expect(one.asked.slice(before)).toEqual([false, true]));
});
