import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

describe("waiting for edits", () => {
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
});

describe("useRun polling", () => {
  it("skips redraws on empty unchanged polls, pauses while hidden, and refreshes immediately on visibilitychange", async () => {
    const runInfo = { id: "r1", startedAt: "2026-12-28T00:00:00.000Z", hint: "go", ended: false };
    const queries: string[] = [];
    let releasePoll!: () => void;
    const answers = [
      { run: runInfo, events: [{ type: "turn", at: 0, message: "hi", find: false }], next: 1, waiting: [] },
      { run: runInfo, events: [], next: 1, waiting: [] },
      { run: runInfo, events: [{ type: "text", at: 1, text: "back" }], next: 2, waiting: [] },
    ];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      queries.push(url);
      const next = answers.shift();
      if (!next) return new Promise((_, stop) => init?.signal?.addEventListener("abort", () => stop(new Error("stopped"))));
      if (queries.length === 2) {
        await new Promise<void>((resolve) => (releasePoll = resolve));
      }
      return Response.json(next);
    });

    let renders = 0;
    let seen: ReturnType<typeof useRun>["followed"];
    function Watcher() {
      const { followed } = useRun("w", "watcher");
      useEffect(() => {
        renders++;
        seen = followed;
      });
      return null;
    }

    await testPage().show(<Watcher />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(seen?.events).toHaveLength(1);
    const rendersAfterFirst = renders;
    const followedAfterFirst = seen;

    // Hide the tab before the second poll (empty, unchanged run) resolves.
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    await act(async () => {
      releasePoll();
      await Promise.resolve();
      await Promise.resolve();
    });
    // Empty poll with identical run must not trigger a re-render or allocate a new followed object.
    expect(renders).toBe(rendersAfterFirst);
    expect(seen).toBe(followedAfterFirst);
    // While hidden, no third poll is started.
    expect(queries).toHaveLength(2);
    expect(queries[1]).toContain("wait=1");
    // What the page knows of the end, so the helper tells at once when the next turn begins by itself.
    expect(queries[1]).toContain("ended=false");

    // Showing the tab again resumes immediately WITHOUT wait=1.
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    await act(async () => {
      document.dispatchEvent({ type: "visibilitychange" } as Event);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queries.length).toBeGreaterThanOrEqual(3);
    expect(queries[2]).not.toContain("wait=1");
    expect(seen?.events).toHaveLength(2);
  });
});
