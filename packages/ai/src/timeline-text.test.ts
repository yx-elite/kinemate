import { type MotionFile, motionFromProposal, type Proposal } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { turnMessage } from "./run-prompt.ts";
import { chosenText, timelineNow } from "./timeline-text.ts";

const proposal: Proposal = {
  belts: [{ id: "top", name: "Top belt", parts: ["/a/belt"], evidence: "flat", sure: "high", direction: [1, 0, 0], surface: 800 }],
  groups: [
    { id: "stop1", name: "Stopper 1", parts: ["/a/rod"], evidence: "a rod", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 20, modelledAt: 0 },
    { id: "turn1", name: "Turntable", parts: ["/a/table"], evidence: "round", sure: "medium", kind: "turn", axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0 },
  ],
  stations: [{ name: "Station 1", at: [100, 0, 800] }],
  cycle: [
    { id: "run", do: "run", belt: "top", start: { first: true }, time: 0.4, why: "in" },
    { id: "up", do: "move", group: "stop1", to: 20, start: { after: "run", wait: 0.1 }, time: 0.5, why: "stop" },
  ],
};

describe("the timeline now", () => {
  it("is nothing before there is a proposal or a motion", () => {
    expect(timelineNow(null)).toBeUndefined();
  });

  it("plays Kinora's draft before anything is accepted, one line per step", () => {
    expect(timelineNow(null, { id: "p001", proposal })).toBe(
      [
        "The timeline now: nothing accepted yet, so it plays your draft from proposal p001: 2 steps, a cycle of 1 s.",
        "- run: Top belt (top) runs; first; 0.4 s (a guess), at 0 to 0.4 s; set by you",
        "- up: Stopper 1 (stop1) moves from 0 to 20 mm (travel 0 to 20 mm); after run + 0.1 s; 0.5 s (a guess), at 0.5 to 1 s; smooth profile; set by you",
      ].join("\n"),
    );
  });

  it("gives every step of motion.json as the engineer left it, approved or not, and a newer draft apart", () => {
    const accepted = motionFromProposal("p001", proposal);
    const motion: MotionFile = {
      ...accepted,
      target: 2,
      steps: [
        { ...accepted.steps[0]!, by: "you", guess: false, approved: { by: "Sam", at: "2026-12-13T10:00:00.000Z" } },
        { ...accepted.steps[1]!, time: 0.3, by: "you", guess: false, ...(accepted.steps[1]!.do === "move" && { profile: { speedUp: 0.2, slowDown: 0.3, soft: 0.5 } }) },
        { id: "spin", do: "move", group: "turn1", to: 90, profile: "air", start: { with: "up" }, time: 1, by: "kinora", guess: true },
      ],
    };
    const text = timelineNow(motion, { id: "p002", proposal })!;
    const [now, draft] = text.split("\n\n");
    expect(now).toBe(
      [
        "The timeline now (motion.json, accepted from proposal p001): 3 steps, a cycle of 1.5 s, aiming for 2 s.",
        "- run: Top belt (top) runs; first; 0.4 s, at 0 to 0.4 s; set by the engineer; approved: only its start may move",
        "- up: Stopper 1 (stop1) moves from 0 to 20 mm (travel 0 to 20 mm); after run + 0.1 s; 0.3 s, at 0.5 to 0.8 s; own profile: speeds up 20%, slows down 30%, soft 0.5; set by the engineer",
        "- spin: Turntable (turn1) moves from 0 to 90 degrees (travel 0 to 90 degrees); with up; 1 s (a guess), at 0.5 to 1.5 s; air profile; set by you",
      ].join("\n"),
    );
    expect(draft).toMatch(/^Your newest draft, proposal p002, not accepted yet: 2 steps/);
    // The accepted proposal's own draft isn't told twice.
    expect(timelineNow(motion, { id: "p001", proposal })).toBe(now);
  });

  it("names the parts that turn see-through for a step, and whether the engineer accepted them", () => {
    const motion = motionFromProposal("p001", proposal);
    motion.steps[1] = { ...motion.steps[1]!, seeThrough: { parts: ["/a/guard"], why: "hides it", accepted: false } };
    expect(timelineNow(motion)).toContain("1 part turns see-through while it plays (proposed, not accepted yet)");
  });
});

describe("the steps you chose", () => {
  it("go to Kinora with their own fields and when they run, before your words, and only steps that are there", () => {
    const motion = motionFromProposal("p001", proposal);
    const text = chosenText(motion, ["up", "nowhere"])!;
    expect(text.split("\n")[0]).toBe("The engineer chose this step on the timeline, and the message is about it. Change only it, with the step tools:");
    const [step] = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    expect(step).toEqual({ ...motion.steps[1], name: "Stopper 1", starts: 0.5, ends: 1 });
    expect(chosenText(motion, ["nowhere"])).toBeUndefined();
    expect(chosenText(null, ["up"])).toBeUndefined();
    const message = turnMessage({ message: "Make it faster.", find: false, timeline: "The timeline now.", chosen: text });
    expect(message.indexOf("The timeline now.")).toBeLessThan(message.indexOf("The engineer chose"));
    expect(message.endsWith("Now: The engineer says: Make it faster.")).toBe(true);
  });
});
