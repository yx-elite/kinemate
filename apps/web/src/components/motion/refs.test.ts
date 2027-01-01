import { describe, expect, it } from "vitest";
import { aboutIn, chosenAgain, chosenKey, numberFor, pathsOf, refsOf, settle, splitChosen, topMatches, withSince } from "./refs";

const pallet = { path: "/line/Pallet:6", words: "Pallet:6" };
const stopper = { mover: "stop1", words: "Stopper 1" };

it("sends the steps, the shots and the things of a message apart, each chip once", () => {
  const step = { id: "up", words: "Stopper 1: up" };
  const shot = { shot: "up", words: "Shot 6: Stopper 1" };
  const chips = [step, { ...pallet, n: 1 }, shot];
  expect(splitChosen(chips)).toEqual({ steps: [step], shots: [shot], refs: [{ ...pallet, n: 1 }] });
  expect(new Set(chips.map(chosenKey)).size).toBe(3);
});

describe("numbers of the things a chat points at", () => {
  it("keeps a thing's number for the whole chat, and gives a new thing the next one", () => {
    const chat = refsOf([{ refs: [{ ...pallet, n: 1 }] }, {}, { refs: [{ ...stopper, n: 2 }, { ...pallet, n: 1 }] }]);
    expect(chat.map((ref) => ref.n)).toEqual([1, 2]);
    expect(numberFor(pallet, chat)).toBe(1);
    expect(numberFor({ path: "/line/Pallet:7", words: "Pallet:7" }, chat)).toBe(3);
    expect(numberFor(stopper, [])).toBe(1);
  });

  it("numbers waiting chips again for another chat, and your words with them", () => {
    const step = { id: "up", words: "Stopper 1: up" };
    const waiting = [step, { ...stopper, n: 3 }, { ...pallet, n: 4 }];
    const settled = settle(waiting, [{ ...pallet, n: 1 }], "Does @3 hold @4? Not @30.");
    expect(settled.chips).toEqual([step, { ...stopper, n: 2 }, { ...pallet, n: 1 }]);
    expect(settled.draft).toBe("Does @2 hold @1? Not @30.");
    // Numbers that fit already stay, and so do your words.
    expect(settle([{ ...stopper, n: 1 }], [], "Why @1?")).toEqual({ chips: [{ ...stopper, n: 1 }], draft: "Why @1?" });
  });

  it("keeps what an edited message was about, and takes along a later thing your new words name", () => {
    const [step, shot] = [{ id: "up", words: "Stopper 1: up" }, { shot: "up", words: "Shot 6: Stopper 1" }];
    const [one, two, three, four] = [{ ...pallet, n: 1 }, { ...stopper, n: 2 }, { path: "/line/Pallet:7", words: "Pallet:7", n: 3 }, { path: "/line/Pallet:8", words: "Pallet:8", n: 4 }];
    const edited = { steps: [step], shots: [shot], refs: [two] };
    // Number 1 is in an earlier message, which stays. The message with 3 and 4 goes, but "@3" must still mean its thing.
    expect(chosenAgain(edited, "Does @1 touch @2 and @3?", [one, two, three, four], [one])).toEqual([step, shot, two, three]);
    expect(chosenAgain({}, "What is this?", [one, two], [one])).toEqual([]);
  });

  it("leaves the steps and the shots of a message behind in another cycle, where the same ids are other steps", () => {
    const message = { steps: [{ id: "up", words: "Stopper 1: up" }], shots: [{ shot: "up", words: "Shot 6: Stopper 1" }], refs: [{ ...pallet, n: 1 }] };
    const all = [...message.steps, ...message.shots, ...message.refs];
    const about = (open: string | undefined, cycle?: string) => chosenAgain(aboutIn(open, { ...message, cycle }), "Faster.", [], []);
    expect(about("c2", "c2")).toEqual(all);
    expect(about("c2", "c1")).toEqual(message.refs);
    // A message with no cycle is about the one the module started with. A module with one cycle has no other.
    expect([about("c1"), about("c2"), about(undefined, "c2")]).toEqual([all, message.refs, all]);
  });

  it("puts a message that couldn't be sent before what you wrote since, each thing once and with its own number", () => {
    const step = { id: "up", words: "Stopper 1: up" };
    const message = { chips: [step, { ...pallet, n: 1 }], draft: "Is @1 heavy?" };
    expect(withSince(message, { chips: [{ ...stopper, n: 1 }, { ...pallet, n: 2 }, step], draft: "Does @1 hold @2?" }, [])).toEqual({ chips: [step, { ...pallet, n: 1 }, { ...stopper, n: 2 }], draft: "Is @1 heavy?\nDoes @2 hold @1?" });
    expect(withSince(message, { chips: [], draft: "" }, [])).toEqual(message);
  });

  it("gives a thing its number in the refused message again, whatever number it had while that was on its way", () => {
    const belt = { mover: "b1", words: "Belt 1" };
    // Sent without its first chip, the message counted from 1: the belt was 2 for a moment, and is 3 again.
    const message = { chips: [{ ...stopper, n: 2 }, { ...belt, n: 3 }], draft: "Compare @2 and @3" };
    expect(withSince(message, { chips: [{ ...belt, n: 2 }], draft: "Also @2" }, [])).toEqual({ chips: message.chips, draft: "Compare @2 and @3\nAlso @3" });
  });

  it("finds the parts a numbered thing stands for", () => {
    const motion = { belts: [], groups: [{ id: "stop1", parts: ["/line/Rod:1", "/line/Head:1"] }] } as never;
    expect(pathsOf(pallet, motion)).toEqual(["/line/Pallet:6"]);
    expect(pathsOf(stopper, motion)).toEqual(["/line/Rod:1", "/line/Head:1"]);
    expect(pathsOf(stopper, null)).toEqual([]);
  });

  it("matches prefixes before substrings up to the limit, preserving input order", () => {
    const items = ["Sub Belt 1", "Belt A", "My Belt 2", "belt b", "Other", "Belt C", "Sub Belt 3"].map((name) => ({ name }));
    expect(topMatches(items, "belt", 4).map((x) => x.name)).toEqual(["Belt A", "belt b", "Belt C", "Sub Belt 1"]);
    expect(topMatches(items, "belt", 2).map((x) => x.name)).toEqual(["Belt A", "belt b"]);
    expect(topMatches(items, "xyz", 4)).toEqual([]);
    expect(topMatches(items, "belt", 0)).toEqual([]);
  });
});
