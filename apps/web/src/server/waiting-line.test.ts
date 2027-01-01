import { randomUUID } from "node:crypto";
import type { Offer } from "@kinemate/ai";
import { FIRST_CYCLE, FIRST_TOUR, type RunEvent, type SentLine, type WaitingMessage, waitingLine } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, hold, HOLD_MS, join, letGo, type LineChat, MessageReadError, nextTurn, noMemory, pause, putInOrder, sendNow, textOf, turnEnded, waitingNow, wasRead } from "./waiting-line";

/** A chat whose turn goes on. Its run is played by the test: `atHand` is what the next answer of a tool takes, and `taken` is on its way. */
function chatOf() {
  let atHand: Offer[] = [];
  const taken = new Set<string>();
  const events: RunEvent[] = [{ type: "turn", message: "What moves?", find: true }];
  const chat: LineChat = {
    events,
    ended: false,
    turn: { cycle: FIRST_CYCLE },
    memory: noMemory(),
    add: async (event) => void events.push(event),
    goOn: vi.fn(),
    run: {
      messages: "next-answer",
      offer: async (messages) => {
        atHand = messages.filter(({ id }) => !taken.has(id));
        return [...taken];
      },
    },
  };
  const ids = new Map<string, string>();
  const write = async (message: string, more: Partial<WaitingMessage> = {}, line?: SentLine) => {
    await join(chat, { message, find: false, effort: "high", ask: false, ...more }, async () => (line ? { line } : {}));
    ids.set(message, waitingLine(events).at(-1)!.id);
  };
  const words = (list: readonly { message: string }[]) => list.map(({ message }) => message);
  return {
    chat,
    write,
    id: (message: string) => ids.get(message)!,
    line: () => words(waitingLine(events)),
    /** What Kinora would read with her next step. */
    atHand: () => atHand.map(({ text }) => text.replace("The engineer says: ", "")),
    next: () => words(nextTurn(chat)),
    said: () => events.flatMap((event) => (event.type === "said" ? [event.message] : [])),
    /** The tool box has the message: it can't come back, and isn't sure to be read yet. */
    take: (message: string) => {
      taken.add(ids.get(message)!);
      atHand = atHand.filter(({ id }) => !taken.has(id));
    },
    read: (message: string) => wasRead(chat, ids.get(message)!),
    end: (how: "done" | "stopped" | "plan-limit" | "failed" | "app-closed") => {
      chat.ended = true;
      turnEnded(chat, how);
    },
  };
}

const ways = () => ({ stop: vi.fn(async () => {}), skip: vi.fn(async () => true), reject: vi.fn() });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a message while Kinora works", () => {
  it("waits in its order, goes with her next step, and stands in the chat once she read it", async () => {
    const { chat, write, line, atHand, said, read } = chatOf();
    await write("The door is fixed.");
    await write("The belt is faster.");
    expect(atHand()).toEqual(["The door is fixed.", "The belt is faster."]);
    expect(waitingNow(chat).map(({ goes }) => goes)).toEqual(["next-answer", "next-answer"]);
    read("The door is fixed.");
    // Told twice, such as by two looks at once, it is read once.
    read("The door is fixed.");
    expect(said()).toEqual(["The door is fixed."]);
    expect(line()).toEqual(["The belt is faster."]);
  });

  it("starts the next turn when the work ends first, with those behind it", async () => {
    const { chat, write, next, line, end } = chatOf();
    await write("The door is fixed.");
    await write("The belt is faster.");
    end("done");
    expect(chat.goOn).toHaveBeenCalledOnce();
    expect(chat.goesOn).toBe(true);
    expect(next()).toEqual(["The door is fixed.", "The belt is faster."]);
    expect(line()).toHaveLength(2);
  });

  it.each(["stopped", "failed", "plan-limit", "app-closed"] as const)("is not sent yet when the turn is %s, and nothing goes by itself", async (how) => {
    const { chat, write, next, end } = chatOf();
    await write("The door is fixed.");
    end(how);
    expect(chat.goOn).not.toHaveBeenCalled();
    expect(waitingNow(chat)).toMatchObject([{ message: "The door is fixed.", paused: true }]);
    expect(next()).toEqual([]);
  });

  it("waits for a turn of its own when it is about another cycle or tour, or finds what moves, and none overtakes it", async () => {
    const tour = (id: string): SentLine => ({ tour: { id, name: id }, shots: [], start: 0, look: "shaded" }) as unknown as SentLine;
    const own: [string, Partial<WaitingMessage>, SentLine?][] = [
      ["cycle", { cycle: "cycle2" }],
      ["find", { find: true }],
      ["tour", { shots: [{ shot: "s1", words: "Shot 1" }] }, tour("tour2")],
    ];
    for (const [words, more, line] of own) {
      const { chat, write, atHand, next, end } = chatOf();
      chat.turn.line = tour(FIRST_TOUR);
      await write("The door is fixed.");
      await write(words, more, line);
      await write("The belt is faster.");
      expect(atHand()).toEqual(["The door is fixed."]);
      expect(waitingNow(chat).map(({ goes }) => goes)).toEqual(["next-answer", "next-turn", "next-turn"]);
      end("done");
      expect(next()).toEqual(["The door is fixed."]);
    }
  });

  it("says that it waits for the next turn with a program that takes none in the middle of one", async () => {
    const { chat, write } = chatOf();
    chat.run = { messages: "next-turn", offer: async () => [] };
    await write("The door is fixed.");
    expect(waitingNow(chat)).toMatchObject([{ goes: "next-turn" }]);
  });

  it("goes with the text about what you chose with it", async () => {
    const { chat, id, write } = chatOf();
    await write("Slower.");
    chat.memory.about.set(id("Slower."), { chosen: "The engineer chose this step." });
    expect(textOf(chat, waitingLine(chat.events)[0])).toBe("The engineer chose this step.\n\nThe engineer says: Slower.");
  });
});

describe("a message you edit, drag or take out", () => {
  it("holds Kinora off it and off those behind it until you are done", async () => {
    const { chat, id, write, atHand, line } = chatOf();
    for (const message of ["A", "B", "C"]) await write(message);
    await hold(chat, [id("B")]);
    expect(atHand()).toEqual(["A"]);
    await change(chat, id("B"), (message) => ({ ...message, message: "B2" }));
    expect(line()).toEqual(["A", "B2", "C"]);
    expect(atHand()).toEqual(["A", "B2", "C"]);
    await change(chat, id("A"), () => undefined);
    expect(atHand()).toEqual(["B2", "C"]);
  });

  it("lets go by itself when the page is gone, unless it asks again", async () => {
    const { chat, id, write, atHand } = chatOf();
    await write("A");
    await hold(chat, [id("A")]);
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1000);
    await hold(chat, [id("A")]);
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1000);
    expect(atHand()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(atHand()).toEqual(["A"]);
  });

  it.each(["goes on", "is done"])("lets go in the turn after the one it began in, which %s, when the page is gone", async (then) => {
    const { chat, id, write, end } = chatOf();
    await write("A");
    await write("B");
    let now = chat;
    await hold(chat, [id("B")], () => now);
    end("done");
    // Each turn is a new object, with the same events and memory.
    const offer = vi.fn(async () => []);
    now = { ...chat, ended: false, goesOn: undefined, goOn: vi.fn(), run: { messages: "next-answer", offer } };
    wasRead(now, id("A"));
    if (then === "is done") {
      now.ended = true;
      turnEnded(now, "done");
    }
    expect(now.goOn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    if (then === "is done") expect(now.goOn).toHaveBeenCalledOnce();
    else expect(offer).toHaveBeenLastCalledWith([{ id: id("B"), text: "The engineer says: B" }]);
  });

  it("holds up the next turn too, which starts once you are done", async () => {
    const { chat, id, write, end, next } = chatOf();
    await write("A");
    await hold(chat, [id("A")]);
    end("done");
    expect(chat.goesOn).toBeUndefined();
    expect(chat.goOn).not.toHaveBeenCalled();
    letGo(chat, [id("A")]);
    expect(chat.goOn).toHaveBeenCalledOnce();
    expect(next()).toEqual(["A"]);
  });

  it("is refused once Kinora has it, and stays as she read it", async () => {
    const { chat, id, write, take, line, read, said } = chatOf();
    await write("A");
    await write("B");
    take("A");
    await expect(change(chat, id("A"), () => undefined)).rejects.toThrow(MessageReadError);
    await expect(hold(chat, [id("A")])).rejects.toThrow("already read");
    expect(line()).toEqual(["A", "B"]);
    read("A");
    await expect(change(chat, id("A"), (message) => ({ ...message, message: "Not A" }))).rejects.toThrow(MessageReadError);
    expect(said()).toEqual(["A"]);
    expect(chat.memory.holds.size).toBe(0);
  });

  it("takes the order you gave, without one that was read while you dragged, and with one that came meanwhile last", async () => {
    const { chat, id, write, take, read, line, atHand } = chatOf();
    for (const message of ["A", "B", "C"]) await write(message);
    take("A");
    // She has A already: the others are held.
    await hold(chat, ["A", "B", "C"].map(id));
    read("A");
    await write("D");
    expect(atHand()).toEqual([]);
    await putInOrder(chat, ["C", "A", "B"].map(id));
    expect(line()).toEqual(["C", "B", "D"]);
    expect(atHand()).toEqual(["C", "B", "D"]);
  });
});

describe("sending now", () => {
  it("stops Kinora and starts the next turn from all of them, or from one while the others stay in line", async () => {
    for (const [which, starts, left] of [[["A", "B", "C"], ["A", "B", "C"], []], [["B"], ["B"], ["A", "C"]]] as const) {
      const { chat, id, write, end, next, read, atHand } = chatOf();
      for (const message of ["A", "B", "C"]) await write(message);
      const how = ways();
      // The stop ends the turn, which must not pause the line this time.
      how.stop.mockImplementation(async () => end("stopped"));
      expect(await sendNow(chat, which.map(id), undefined, how)).toBe(true);
      expect(how.stop).toHaveBeenCalledOnce();
      expect(next()).toEqual(starts);
      expect(waitingNow(chat).some(({ paused }) => paused)).toBe(false);
      // The next turn goes on with them, and the others follow at its next step.
      Object.assign(chat, { ended: false, goesOn: undefined });
      which.forEach(read);
      await vi.waitFor(() => expect(atHand()).toEqual(left));
    }
  });

  it("doesn't stop Kinora when she reads it this very moment", async () => {
    const { chat, id, write, take } = chatOf();
    await write("A");
    take("A");
    const how = ways();
    expect(await sendNow(chat, [id("A")], undefined, how)).toBe(false);
    expect(how.stop).not.toHaveBeenCalled();
    expect(chat.goesOn).toBeUndefined();
  });

  it("sends what was not sent yet after a stop", async () => {
    const { chat, id, write, end, next } = chatOf();
    await write("A");
    await write("B");
    end("stopped");
    const how = ways();
    expect(await sendNow(chat, [id("B")], undefined, how)).toBe(true);
    expect(how.stop).not.toHaveBeenCalled();
    expect(next()).toEqual(["B"]);
    expect(waitingNow(chat).map(({ paused }) => paused)).toEqual([undefined, undefined]);
  });

  it("starts the next turn when the work ends by itself just then, however it ends, and never with one she read in its last moment", async () => {
    const waitsIn = { type: "question", id: "q1", question: "How far?", options: [] } as RunEvent;
    for (const how of ["done", "failed"] as const) {
      for (const waits of [undefined, "q1"]) {
        for (const reads of [false, true]) {
          const { chat, id, write, end, next, read } = chatOf();
          await chat.add!(waitsIn);
          await write("A");
          await write("B");
          // In a run that is ending an offer waits for the end, as in `Run.offer`.
          chat.run!.offer = async () => {
            if (chat.ended) return [];
            if (reads) read("A");
            end(how);
            return [];
          };
          const ended = ways();
          expect(await sendNow(chat, [id("A")], waits, ended)).toBe(!reads);
          for (const way of Object.values(ended)) expect(way).not.toHaveBeenCalled();
          expect(next()).toEqual(reads ? (how === "done" ? ["B"] : []) : ["A"]);
        }
      }
    }
  });

  it("stops the turn for a message that needs its own, and skips no question and rejects no change for it", async () => {
    for (const event of [{ type: "question", id: "w1", question: "How far?", options: [] }, { type: "change", id: "w1", why: "Faster.", ask: true, steps: [] }] as unknown as RunEvent[]) {
      const { chat, id, write, end, next } = chatOf();
      await chat.add!(event);
      await write("A");
      await write("B", { cycle: "cycle2" });
      const how = ways();
      how.stop.mockImplementation(async () => end("stopped"));
      expect(await sendNow(chat, [id("B")], "w1", how)).toBe(true);
      expect(how.stop).toHaveBeenCalledOnce();
      expect(how.skip).not.toHaveBeenCalled();
      expect(how.reject).not.toHaveBeenCalled();
      expect(next()).toEqual(["B"]);
      expect(waitingNow(chat).some(({ paused }) => paused)).toBe(false);
    }
  });

  it("skips every open question of a set, and the messages are at hand before the answer is", async () => {
    const { chat, id, write, atHand } = chatOf();
    const ask = (question: string, set?: { id: string; place: number; of: number }): RunEvent => ({ type: "question", id: question, question, options: [], ...(set && { set }) });
    for (const event of [ask("q1", { id: "set1", place: 1, of: 3 }), ask("q2", { id: "set1", place: 2, of: 3 }), ask("q3", { id: "set1", place: 3, of: 3 }), ask("q4")]) await chat.add!(event);
    await chat.add!({ type: "answer", id: "q1", answer: "25 mm" });
    await write("A");
    await hold(chat, [id("A")]);
    const how = ways();
    how.skip.mockImplementation(async () => {
      expect(atHand()).toEqual(["A"]);
      return true;
    });
    expect(await sendNow(chat, [id("A")], "q3", how)).toBe(false);
    expect(how.skip.mock.calls).toEqual([["q2"], ["q3"]]);
    expect(how.stop).not.toHaveBeenCalled();
  });

  it("rejects the change that waits, and ends nothing when it was answered meanwhile", async () => {
    const { chat, id, write } = chatOf();
    await chat.add!({ type: "change", id: "1.c1", why: "Faster.", ask: true, steps: [] } as unknown as RunEvent);
    await write("A");
    const how = ways();
    await sendNow(chat, [id("A")], "1.c1", how);
    expect(how.reject.mock.calls).toEqual([["1.c1"]]);
    await chat.add!({ type: "change-end", id: "1.c1", result: "rejected" });
    await sendNow(chat, [id("A")], "1.c1", how);
    expect(how.reject).toHaveBeenCalledOnce();
    expect(how.stop).not.toHaveBeenCalled();
  });

  it("refuses a message that isn't in the line any more", async () => {
    const { chat } = chatOf();
    await expect(sendNow(chat, [randomUUID()], undefined, ways())).rejects.toThrow(MessageReadError);
  });
});

it("is paused once: a line that is paused already, or empty, adds nothing to the chat", async () => {
  const { chat, write } = chatOf();
  await pause(chat);
  await write("A");
  await pause(chat);
  await pause(chat);
  expect(chat.events.filter(({ type }) => type === "waiting")).toHaveLength(2);
});
