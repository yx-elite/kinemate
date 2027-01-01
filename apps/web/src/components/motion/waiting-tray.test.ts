import type { WaitingNow } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import type { Asked } from "./chat-items";
import { endsFor, headOf } from "./waiting-tray";

const message = (more: Partial<WaitingNow> = {}): WaitingNow => ({ id: crypto.randomUUID(), message: "Slower.", find: false, effort: "high", ask: true, goes: "next-answer", ...more });
const own = message({ goes: "next-turn" });
const paused = message({ goes: "next-turn", paused: true });
const waits = (kind: Asked["kind"]) => [{ kind, id: `${kind}-1` } as Asked];
const head = (rows: WaitingNow[], { going = true, asked = [] as Asked[], editing = false } = {}) => headOf(rows, { going, asked, editing });

describe("the head of the waiting messages", () => {
  it("promises the next step only for what goes there", () => {
    expect(head([message()])).toMatchObject({ says: "Read at the next step", button: "Stop and send", tip: "Stops Kinora, then sends your message" });
    expect(head([message(), message()])).toMatchObject({ says: "Read at the next step", button: "Send all", tip: "Stops Kinora, then sends all messages" });
    expect(head([own]).says).toBe("Sent when Kinora is done");
    expect(head([message(), own]).says).toBe("Sent in this order");
  });

  it("goes with the question or the change that waits, and ends only that", () => {
    expect(head([message()], { asked: waits("question") })).toMatchObject({ says: "Read after your answer", button: "Skip and send", tip: "Skips the question, then sends your message" });
    expect(head([message(), message()], { asked: waits("change") })).toMatchObject({ says: "Read after you decide", button: "Reject and send", tip: "Rejects the change, then sends all messages" });
  });

  it("stops the work for a message that needs its own turn, and for one behind a permission", () => {
    expect(head([own], { asked: waits("question") })).toMatchObject({ says: "Sent when Kinora is done", button: "Stop and send" });
    expect(head([message()], { asked: waits("permission") })).toMatchObject({ says: "Read after your answer", button: "Stop and send" });
  });

  it("says what isn't sent, and then has nothing to stop", () => {
    expect(head([paused], { going: false })).toMatchObject({ says: "Not sent yet", button: "Send", tip: undefined });
    expect(head([paused, paused], { going: false })).toMatchObject({ button: "Send all" });
    expect(head([paused, message()]).says).toBe("1 not sent yet");
  });

  it("says that Kinora waits while you edit", () => {
    expect(head([message(), message()], { editing: true }).says).toBe("Kinora waits for your edit");
  });
});

describe("sending one of them now", () => {
  it("ends the question or the change only for a message that goes with the answer, wherever it stands", () => {
    const ends = (one: WaitingNow, kind?: Asked["kind"], going = true) => endsFor(one, { going, asked: kind ? waits(kind) : [] });
    expect(ends(message(), "question")).toEqual({ ends: "question", waits: "question-1" });
    expect(ends(message(), "change")).toEqual({ ends: "change", waits: "change-1" });
    for (const kind of ["question", "change"] as const) expect(ends(own, kind)).toEqual({ ends: "work" });
    expect(ends(message(), "permission")).toEqual({ ends: "work" });
    expect(ends(message())).toEqual({ ends: "work" });
    expect(ends(paused, undefined, false)).toEqual({ ends: "nothing" });
  });
});
