import type { HistoryEvent } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { joinSessions } from "./sessions";

const a = { user: "Engineer A", computer: "Computer A" };
const b = { user: "Engineer B", computer: "Computer B" };
/** Events from the oldest to the newest, one a minute, handed over newest first as the helper does. */
const history = (...events: [HistoryEvent["kind"], typeof a][]): HistoryEvent[] =>
  events.map(([kind, by], minute) => ({ id: `${minute}`, kind, by, at: `2026-12-23T09:0${minute}:00.000Z` }) as HistoryEvent).reverse();
const told = (events: HistoryEvent[]) => joinSessions(events).map(({ kind, id, since }) => [kind, id, since?.slice(14, 16)]);

describe("joinSessions", () => {
  it("makes one row of a start and the stop that ended it", () => {
    expect(told(history(["build", a], ["stop", a], ["build", a], ["stop", a]))).toEqual([
      ["stop", "3", "02"],
      ["stop", "1", "00"],
    ]);
  });

  it("keeps what happened in between", () => {
    expect(told(history(["build", a], ["save", a], ["stop", a]))).toEqual([
      ["stop", "2", "00"],
      ["save", "1", undefined],
    ]);
  });

  it("keeps a start with no end, and an end with no start", () => {
    expect(told(history(["stop", b], ["build", a]))).toEqual([
      ["build", "1", undefined],
      ["stop", "0", undefined],
    ]);
  });

  it("never joins two people, or a stretch a take-over began", () => {
    expect(told(history(["build", a], ["take-over", b], ["stop", b], ["build", a]))).toEqual([
      ["build", "3", undefined],
      ["stop", "2", undefined],
      ["take-over", "1", undefined],
      ["build", "0", undefined],
    ]);
  });

  it("leaves the events it was given as they are", () => {
    const events = history(["build", a], ["stop", a]);
    joinSessions(events);
    expect(events).toEqual(history(["build", a], ["stop", a]));
  });
});
