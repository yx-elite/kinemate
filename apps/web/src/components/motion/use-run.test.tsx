import { act, useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useChoice } from "@/components/look/use-choice";
import { useHistory } from "@/components/model/use-history";
import { testPage } from "@/testing/page";
import { useRun } from "./use-run";

vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

type Tour = { shots?: { id: string }[] };
let tour: ReturnType<typeof useChoice<Tour>>;
let run: ReturnType<typeof useRun>;
/** What the page asked the helper to do, once the helper did it. */
let done: string[];

function Stage() {
  const now = { tour: useChoice<Tour>({ path: "look" }, "tours", undefined, true, useHistory(true)), run: useRun("w", "infeed") };
  useEffect(() => void ({ tour, run } = now));
  return null;
}

beforeEach(async () => {
  vi.useFakeTimers();
  done = [];
  vi.stubGlobal("fetch", async (url: string, { method, signal }: RequestInit) => {
    // The chat has no news.
    if (method !== "POST") return new Promise((_, stop) => signal?.addEventListener("abort", () => stop(new Error("stopped"))));
    const what = url.split("/").at(-1)!;
    // Every save takes its time.
    await new Promise((saved) => setTimeout(saved, what === "look" ? 100 : 10));
    done.push(what);
    return Response.json({ id: "chat", format: 1, belts: [], groups: [], stations: [], steps: [] });
  });
  await testPage().show(<Stage />);
});
afterEach(() => vi.useRealTimers());

it.each([
  ["a message", () => run.start({ message: "Shorter, please.", find: false }, { effort: "high", ask: true }), "runs"],
  ["an answer to a change", () => run.decide("change", true), "answer"],
  ["Undo all", () => run.undo(), "undo"],
])("%s goes to the helper once your own last change is saved, so the helper never works on the tour from before it", async (_, ask, name) => {
  await act(async () => tour.change({ shots: [] }));
  await act(async () => {
    void ask();
    await vi.advanceTimersByTimeAsync(1_000);
  });
  expect(done).toEqual(["look", name]);
});
