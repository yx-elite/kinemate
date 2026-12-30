import { describe, expect, it } from "vitest";
import { type Checkpoint, RunEvent, sameCheckpoint } from "./ai-run.ts";
import { rememberedEvents, shownEvents, turnStart, unfinishedRewind } from "./rewind.ts";

const point = (letter: string): Checkpoint => ({ revision: "rev01", look: letter.repeat(64), placement: "0".repeat(64) });
const turn = (message: string) => RunEvent.parse({ type: "turn", message, find: false, point: point("a") });
const changed = (id: string, mark?: string) => RunEvent.parse({ type: "change-end", id, result: "applied", steps: [], ...(mark && { mark }) });
const rewound = (id: string, turnNumber: number, keepsChat: boolean, was: string | undefined, mark: string) =>
  RunEvent.parse({ type: "rewound", id, turn: turnNumber, keepsChat, before: point("b"), to: point("a"), ...(was && { was }), mark });
const undone = (id: string, was: string, mark: string) => RunEvent.parse({ type: "rewind-undone", id, was, mark });

const TALK = [turn("one"), changed("1.c1"), turn("two"), changed("2.c1"), turn("three"), changed("3.c1")];
/** What shows, in short: words of a turn, changes with their mark, and the lines of rewinds. */
const short = (events: RunEvent[]) =>
  shownEvents(events).map((event) =>
    event.type === "turn" ? event.message : event.type === "change-end" ? `${event.id}@${event.mark ?? ""}` : event.type === "undone" ? `gone ${event.ids.join()}` : event.type === "rewound" ? `line ${event.id}` : event.type,
  );

describe("shownEvents", () => {
  it("shows every event of a chat nobody rewound", () => expect(shownEvents(TALK)).toEqual(TALK));

  it("takes away the turns from the message on, and keeps the changes before it ones you can undo", () => {
    expect(short([...TALK, rewound("r1", 1, false, undefined, "m1")])).toEqual(["one", "1.c1@m1", "line r1"]);
  });

  it("keeps the chat when asked, and says which changes are gone from the machine", () => {
    expect(short([...TALK, rewound("r1", 1, true, undefined, "m1")])).toEqual(["one", "1.c1@m1", "two", "2.c1@m1", "three", "3.c1@m1", "gone 2.c1,3.c1", "line r1"]);
  });

  it("shows all of it again after Undo", () => {
    for (const keepsChat of [true, false]) {
      expect(short([...TALK, rewound("r1", 1, keepsChat, undefined, "m1"), undone("r1", "m1", "m2")])).toEqual(["one", "1.c1@m2", "two", "2.c1@m2", "three", "3.c1@m2"]);
    }
  });

  it("says that a change made between a rewind and its Undo is gone", () => {
    const events = [...TALK, rewound("r1", 1, true, undefined, "m1"), turn("four"), changed("4.c1", "m1"), undone("r1", "m1", "m2")];
    expect(short(events)).toEqual(["one", "1.c1@m2", "two", "2.c1@m2", "three", "3.c1@m2", "four", "4.c1@m1", "gone 4.c1"]);
  });

  it("goes back one rewind at a time", () => {
    const twice = [...TALK, rewound("r1", 2, false, undefined, "m1"), rewound("r2", 0, false, "m1", "m2")];
    expect(short(twice)).toEqual(["line r2"]);
    expect(short([...twice, undone("r2", "m2", "m3")])).toEqual(["one", "1.c1@m3", "two", "2.c1@m3", "line r1"]);
    expect(short([...twice, undone("r2", "m2", "m3"), undone("r1", "m3", "m4")])).toEqual(["one", "1.c1@m4", "two", "2.c1@m4", "three", "3.c1@m4"]);
  });

  it("leaves a change from before a restore one that can't be undone", () => {
    expect(short([turn("one"), changed("1.c1"), turn("two"), changed("2.c1", "restored"), turn("three"), rewound("r1", 2, false, "restored", "m1")])).toEqual(["one", "1.c1@", "two", "2.c1@m1", "line r1"]);
  });
});

describe("shownEvents of a chat that goes on after a rewind", () => {
  const four = [turn("four"), changed("4.c1", "m1")];
  const edited = (message: string, from: number) => RunEvent.parse({ type: "turn", message, find: false, point: point("a"), from });

  it("goes on from the message after Rewind everything, and its Undo brings the old messages back before the new ones", () => {
    const events = [...TALK, rewound("r1", 1, false, undefined, "m1"), ...four];
    expect(short(events)).toEqual(["one", "1.c1@m1", "line r1", "four", "4.c1@m1"]);
    expect(short([...events, undone("r1", "m1", "m2")])).toEqual(["one", "1.c1@m2", "two", "2.c1@m2", "three", "3.c1@m2", "four", "4.c1@m1", "gone 4.c1"]);
  });

  it("puts an edited message in place of the turns from there on, and keeps the line, whose Undo brings them back", () => {
    for (const keepsChat of [true, false]) {
      const events = [...TALK, rewound("r1", 1, keepsChat, undefined, "m1"), ...four, edited("one again", 0)];
      expect(short(events).filter((one) => !one.startsWith("gone"))).toEqual(["line r1", "one again"]);
      expect(short([...events, undone("r1", "m1", "m2")])).toEqual(["one", "1.c1@m2", "two", "2.c1@m2", "three", "3.c1@m2", "one again"]);
    }
  });

  it("says that a change is back once the rewind goes to before you had undone it", () => {
    const gone = (...ids: string[]) => RunEvent.parse({ type: "undone", ids });
    const events = [...TALK, gone("3.c1"), turn("four"), gone("2.c1"), turn("five")];
    // Before "four" only the third change was undone; before "three" the third wasn't made yet.
    expect(short([...events, rewound("r1", 3, true, undefined, "m1")])).toEqual(["one", "1.c1@m1", "two", "2.c1@m1", "three", "3.c1@m1", "gone 3.c1", "four", "five", "line r1"]);
    expect(short([...events, rewound("r1", 2, true, undefined, "m1")])).toEqual(["one", "1.c1@m1", "two", "2.c1@m1", "three", "3.c1@m1", "four", "five", "gone 3.c1", "line r1"]);
    // One you undid after the rewind is back after its Undo.
    expect(short([...TALK, rewound("r1", 2, true, undefined, "m1"), gone("2.c1"), undone("r1", "m1", "m2")])).toEqual(["one", "1.c1@m2", "two", "2.c1@m2", "three", "3.c1@m2"]);
  });
});

describe("a rewind that never reached the machine", () => {
  const failed = (mark: string) => RunEvent.parse({ type: "rewind-failed", mark });

  it("counts for nothing, and neither does such an Undo", () => {
    expect(short([...TALK, rewound("r1", 1, false, undefined, "m1"), failed("m1")])).toEqual(short(TALK));
    const events = [...TALK, rewound("r1", 1, false, undefined, "m1"), turn("four")];
    expect(short([...events, undone("r1", "m1", "m2"), failed("m2")])).toEqual(short(events));
    expect(short([...events, undone("r1", "m1", "m2"), failed("m2"), undone("r1", "m1", "m3")])).toEqual(["one", "1.c1@m3", "two", "2.c1@m3", "three", "3.c1@m3", "four"]);
  });

  it("is found by the module's last switch, which is still the one from before it", () => {
    const events = [...TALK, rewound("r1", 1, false, "m0", "m1")];
    expect(unfinishedRewind(events, "m0")).toEqual({ type: "rewind-failed", mark: "m1" });
    expect(unfinishedRewind(events, "m1")).toBeUndefined();
    expect(unfinishedRewind([...events, failed("m1")], "m0")).toBeUndefined();
    expect(unfinishedRewind([...TALK, rewound("r1", 1, false, undefined, "m1")], "")).toEqual({ type: "rewind-failed", mark: "m1" });
    expect(unfinishedRewind([...events, undone("r1", "m1", "m2")], "m1")).toEqual({ type: "rewind-failed", mark: "m2" });
    // Nothing to put back: no switch was to come.
    expect(unfinishedRewind([...TALK, rewound("r1", 1, false, "m0", "m0")], "m0")).toBeUndefined();
    expect(unfinishedRewind(TALK, "")).toBeUndefined();
  });
});

describe("rememberedEvents", () => {
  const words = (events: RunEvent[]) => rememberedEvents(events).flatMap((event) => (event.type === "turn" ? [event.message] : []));

  it("leaves out what Kinora may not know any more, and starts anew when the chat got turns back she never saw together", () => {
    expect(words(TALK)).toEqual(["one", "two", "three"]);
    expect(words([...TALK, rewound("r1", 1, true, undefined, "m1"), turn("four")])).toEqual(["one", "two", "three", "four"]);
    const back = [...TALK, rewound("r1", 1, false, undefined, "m1")];
    expect(words(back)).toEqual([]);
    expect(words([...back, turn("four")])).toEqual(["four"]);
    expect(words([...back, undone("r1", "m1", "m2")])).toEqual(["one", "two", "three"]);
    expect(words([...back, turn("four"), undone("r1", "m1", "m2")])).toEqual([]);
    expect(words([...back, turn("four"), undone("r1", "m1", "m2"), turn("five")])).toEqual(["five"]);
  });
});
