import { describe, expect, it } from "vitest";
import type { RunEvent, WaitingMessage } from "./ai-run.ts";
import { waitingLine } from "./waiting.ts";

const ONE = "0a7f3f52-6a5e-4d0e-9f5b-0d6b1c1f1a11";
const TWO = "1b7f3f52-6a5e-4d0e-9f5b-0d6b1c1f1a22";
const waits = (id: string, message: string): WaitingMessage => ({ id, message, find: false, effort: "high", ask: false });
const line = (...messages: WaitingMessage[]): RunEvent => ({ type: "waiting", messages });

describe("waitingLine", () => {
  const first = waits(ONE, "The door is fixed.");
  const second = waits(TWO, "The belt is faster.");

  it("is what the last change made of it", () => {
    expect(waitingLine([])).toEqual([]);
    expect(waitingLine([line(first), line(first, second), line(second, first)])).toEqual([second, first]);
    expect(waitingLine([line(first), line()])).toEqual([]);
  });

  it("lets go of a message the moment Kinora read it, or it started a turn", () => {
    const events: RunEvent[] = [line(first, second), { type: "said", id: ONE, message: first.message, find: false }];
    expect(waitingLine(events)).toEqual([second]);
    expect(waitingLine([...events, { type: "turn", waited: TWO, message: second.message, find: false }])).toEqual([]);
  });
});
