import type { LineChange, WaitingNow } from "@kinemate/schema";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { testPage } from "@/testing/page";
import type { ChatItem } from "./chat-items";
import { lineWith, useHold, useWaiting, type Waiting } from "./use-waiting";

const toasts = vi.hoisted(() => ({ said: [] as string[] }));
// These tests have no page to fly over.
vi.mock("./message-flight", () => ({ leavesBox: () => undefined }));
vi.mock("sonner", () => ({ toast: { error: (words: string) => toasts.said.push(words) } }));

const message = (id: string, words = id): WaitingNow => ({ id, message: words, find: false, effort: "high", ask: true, goes: "next-answer" });
const writing = (words: string) => ({ message: words, find: false, effort: "high", ask: true }) as const;
const NOTHING = { added: [], removed: [], words: {} };

describe("lineWith", () => {
  const helpers = [message("a"), message("b"), message("c")];

  it("shows your own changes over the helper's line", () => {
    const line = lineWith(helpers, { ...NOTHING, added: [message("d")], removed: ["a"], words: { b: "slower" } });
    expect(line.map(({ message }) => message)).toEqual(["slower", "c", "d"]);
  });

  it("keeps the order you gave them when one was read meanwhile or came later", () => {
    const order = ["c", "b", "a"];
    expect(lineWith([message("a"), message("c"), message("new")], { ...NOTHING, order }).map(({ id }) => id)).toEqual(["c", "a", "new"]);
  });

  it("has a message once, also while the helper's news and the page's own both know it", () => {
    expect(lineWith(helpers, { ...NOTHING, added: [message("c")] })).toHaveLength(3);
  });
});

describe("useWaiting", () => {
  let line: Waiting;
  /** What the page asked the helper, in the order it arrived. */
  let asked: unknown[];
  /** Ends what the helper was asked first and hasn't answered: well, or with an error. */
  let answers: ((failed?: Error) => void)[];
  const ask = (what: unknown) => {
    asked.push(what);
    return new Promise((done, fail) => answers.push((failed) => (failed ? fail(failed) : done(undefined))));
  };
  const helper = { change: (what: LineChange) => ask(what), letGoLast: (ids: string[]) => ask({ last: ids }), sendNow: (ids: string[], waits?: string) => ask({ do: "send", ids, waits }) };
  let page: ReturnType<typeof testPage>;

  function Chat({ waiting, items = [], held }: { waiting: WaitingNow[]; items?: ChatItem[]; held?: string[] }) {
    const now = useWaiting(waiting, items, helper);
    useHold(now, held);
    useEffect(() => void (line = now));
    return null;
  }
  const show = (props: Parameters<typeof Chat>[0]) => page.show(<Chat {...props} />);
  const answer = (failed?: Error) => act(async () => answers.shift()!(failed));
  const ids = () => line.rows.map(({ id }) => id);

  beforeEach(() => {
    asked = [];
    answers = [];
    toasts.said = [];
    page = testPage();
  });
  afterEach(() => vi.useRealTimers());

  it("shows what you wrote at once, and as one and the same when the helper has it and when it stands in the chat", async () => {
    await show({ waiting: [] });
    let posted: string | undefined;
    await act(async () => void line.add(writing("Slower."), async (id) => void (posted = id), false));
    expect(line.rows).toMatchObject([{ id: posted, message: "Slower." }]);
    await show({ waiting: [message(posted!, "Slower.")] });
    expect(ids()).toEqual([posted]);
    await show({ waiting: [], items: [{ kind: "you", id: posted, message: "Slower.", find: false, turn: 0 } as ChatItem] });
    expect(ids()).toEqual([]);
  });

  it("gives a message back when the helper didn't take it", async () => {
    await show({ waiting: [] });
    let failed: unknown;
    await act(async () => void line.add(writing("Slower."), () => Promise.reject(new Error("no network")), false).catch((error: unknown) => (failed = error)));
    expect(failed).toMatchObject({ message: "no network" });
    expect(ids()).toEqual([]);
  });

  it("sends your changes one after the other, in the order you made them", async () => {
    await show({ waiting: [message("a"), message("b")] });
    await act(async () => {
      void line.remove("a");
      void line.edit("b", "Slower.");
    });
    expect(line.rows).toMatchObject([{ id: "b", message: "Slower." }]);
    expect(asked).toEqual([{ do: "remove", id: "a" }]);
    await answer();
    expect(asked).toEqual([{ do: "remove", id: "a" }, { do: "edit", id: "b", message: "Slower." }]);
  });

  it("takes a change back and says why when the helper refuses it", async () => {
    await show({ waiting: [message("a"), message("b")] });
    await act(async () => void line.edit("a", "Slower."));
    await answer(new ApiError({ code: "MESSAGE_READ", message: "Kinora has read this message already." }));
    await act(async () => void line.remove("b"));
    await answer(new Error("no network"));
    expect(line.rows).toMatchObject([{ id: "a", message: "a" }, { id: "b" }]);
    expect(toasts.said).toEqual(["Kinora has read this message already.", "no network"]);
  });

  it("leaves the messages you drag in your hand while news comes, and then goes by the helper's order again", async () => {
    await show({ waiting: [message("a"), message("b"), message("c")] });
    await act(async () => line.show(["c", "a", "b"]));
    await show({ waiting: [message("b"), message("c")] });
    expect(ids()).toEqual(["c", "b"]);
    await act(async () => void line.order(["c", "b"]));
    await answer();
    await show({ waiting: [message("c"), message("b")] });
    await show({ waiting: [message("b"), message("c")] });
    expect(ids()).toEqual(["b", "c"]);
  });

  it("keeps your newest order and words while news of older ones comes, and shows another window's change after that", async () => {
    await show({ waiting: [message("a"), message("b"), message("c")] });
    await act(async () => {
      void line.order(["b", "c", "a"]);
      void line.order(["b", "a", "c"]);
      void line.edit("a", "Slower.");
    });
    await answer();
    await show({ waiting: [message("b"), message("c"), message("a")] });
    expect(ids()).toEqual(["b", "a", "c"]);
    await answer();
    await answer();
    await show({ waiting: [message("b"), message("a", "Slower."), message("c")] });
    await show({ waiting: [message("c"), message("b"), message("a", "Faster.")] });
    expect(line.rows).toMatchObject([{ id: "c" }, { id: "b" }, { id: "a", message: "Faster." }]);
  });

  it("keeps messages from Kinora for as long as you hold them, and never longer than the page is there", async () => {
    vi.useFakeTimers();
    const waiting = [message("a")];
    await show({ waiting, held: ["a"] });
    await answer();
    expect(asked).toEqual([{ do: "hold", ids: ["a"] }]);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    await answer();
    expect(asked).toHaveLength(2);
    await act(async () => void window.dispatchEvent(new Event("pagehide")));
    expect(asked.at(-1)).toEqual({ last: ["a"] });
    await show({ waiting });
    expect(asked.at(-1)).toEqual({ do: "let-go", ids: ["a"] });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(asked).toHaveLength(4);
  });
});
