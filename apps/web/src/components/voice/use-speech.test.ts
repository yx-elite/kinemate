import type { SpeechState, VoiceChange } from "@kinemate/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { useSpeech } from "./use-speech";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ api }));

/** What the helper answers while a model downloads: `language` stands for the voice settings. */
const answer = (language: string, done = 1) => ({ voice: { language }, models: [{ id: "small", download: { done, total: 9 } }] }) as unknown as SpeechState;
const change = (language: string) => ({ language }) as VoiceChange;

/** The reads on their way: each answers when the test says so. */
let reads: ((state: SpeechState) => void)[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  reads = [];
  api.get.mockImplementation(() => new Promise((resolve) => reads.push(resolve)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps a setting changed while an older answer was on its way, and asks again", async () => {
  api.post.mockImplementation(async (_path, _shape, sent: VoiceChange) => answer(sent.language!));
  const page = await openPage(() => useSpeech(answer("auto")));
  await page.does(() => vi.advanceTimersByTime(500));
  await page.does(() => page.now.change(change("de")));
  await page.does(() => reads[0](answer("auto", 2)));
  expect(page.now.state.voice.language).toBe("de");

  await page.does(() => reads[1](answer("de", 3)));
  expect(page.now.state).toEqual(answer("de", 3));
});

it("asks only once a change is saved, so the answer knows it", async () => {
  let save: () => void = () => {};
  api.post.mockImplementation(() => new Promise((resolve) => (save = () => resolve(answer("de")))));
  const page = await openPage(() => useSpeech(answer("auto")));
  await page.does(() => void page.now.change(change("de")));
  await page.does(() => vi.advanceTimersByTime(500));
  expect(reads).toHaveLength(0);
  await page.does(() => save());
  expect(reads).toHaveLength(1);
});
