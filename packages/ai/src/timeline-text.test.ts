import { changeCycles, mergeProposal, type MotionFile, type Proposal } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { turnMessage } from "./run-prompt.ts";
import { checkText, chosenRefsText, chosenText, cyclesText, timelineNow } from "./timeline-text.ts";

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
        "- run: Top belt (top) runs; first; 0.4 s (a guess), at 0 to 0.4 s; set by Kinora",
        "- up: Stopper 1 (stop1) moves from 0 to 20 mm (travel 0 to 20 mm); after run + 0.1 s; 0.5 s (a guess), at 0.5 to 1 s; smooth profile; set by Kinora",
        "What holds what (worked out from the steps, as the 3D view plays them; a thing keeps its place when it changes hands, and the next step moves it on from there; a thing on another carried thing goes wherever that goes):",
        "- Wrong: Stopper 1 (stop1) ends the cycle at 20 mm but starts it at 0 mm, so it jumps as the cycle starts again. Move it back before the end, or start it where it ends (startsAt).",
      ].join("\n"),
    );
  });

  it("gives every step of motion.json as the engineer left it, approved or not, and a newer draft apart", () => {
    const accepted = mergeProposal(null, "p001", proposal);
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
        "- spin: Turntable (turn1) moves from 0 to 90 degrees (travel 0 to 90 degrees); with up; 1 s (a guess), at 0.5 to 1.5 s; air profile; set by Kinora",
        "What holds what (worked out from the steps, as the 3D view plays them; a thing keeps its place when it changes hands, and the next step moves it on from there; a thing on another carried thing goes wherever that goes):",
        "- Wrong: Stopper 1 (stop1) ends the cycle at 20 mm but starts it at 0 mm, so it jumps as the cycle starts again. Move it back before the end, or start it where it ends (startsAt).",
        "- Wrong: Turntable (turn1) ends the cycle at 90 degrees but starts it at 0 degrees, so it jumps as the cycle starts again. Move it back before the end, or start it where it ends (startsAt). A table that turns on one station each cycle spins instead (spins).",
      ].join("\n"),
    );
    expect(draft).toMatch(/^Your newest draft, proposal p002, not accepted yet: 2 steps/);
    // The accepted proposal's own draft isn't told twice.
    expect(timelineNow(motion, { id: "p001", proposal })).toBe(now);
  });

  it("names the accepted proposal only when the motion was taken from one whole", () => {
    const { fromProposal: _, ...stepByStep } = mergeProposal(null, "p001", proposal);
    expect(timelineNow(stepByStep)).toMatch(/^The timeline now \(motion.json\): 2 steps/);
  });

  it("reads Kinora's newest draft as the page plays it: laid over the saved motion, so approvals and the engineer's profile stay", () => {
    const accepted = mergeProposal(null, "p001", proposal);
    const motion: MotionFile = {
      ...accepted,
      steps: [
        { ...accepted.steps[0]!, time: 0.6, by: "you", guess: false, approved: { by: "Sam", at: "2026-12-13T10:00:00.000Z" } },
        { ...accepted.steps[1]!, ...(accepted.steps[1]!.do === "move" && { profile: "air" as const }) },
      ],
    };
    const draft = timelineNow(motion, { id: "p002", proposal })!.split("\n\n")[1]!.split("\n");
    expect(draft[1]).toBe("- run: Top belt (top) runs; first; 0.6 s, at 0 to 0.6 s; set by the engineer; approved: only its start may move");
    expect(draft[2]).toContain("; air profile; set by Kinora");
  });

  it("says who holds each carried thing through the cycle, and where it ends, placed by the part list's boxes", () => {
    // A pallet on the belt, 80 mm before Station 1, over a pop-up that meets it 10 mm up and lifts it.
    const carrying: Proposal = {
      ...proposal,
      groups: [
        { id: "popup", name: "Pop-up", parts: ["/a/lift"], evidence: "a lift", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 80, modelledAt: 0, carries: { from: 10 } },
        { id: "pallet1", name: "Pallet 1", parts: ["/a/pallet"], evidence: "a plate", sure: "high", kind: "carried", on: "top" },
      ],
      cycle: [
        { id: "in", do: "run", belt: "top", start: { first: true }, time: 1, why: "in" },
        { id: "up", do: "move", group: "popup", to: 80, profile: "even", start: { after: "in" }, time: 0.8, why: "lift" },
        { id: "down", do: "move", group: "popup", to: 0, profile: "even", start: { after: "up" }, time: 0.8, why: "lower" },
        { id: "out", do: "pass", thing: "pallet1", to: "away", start: { after: "down" }, time: 0.4, why: "leaves" },
      ],
    };
    const parts = [
      { path: "/a/lift", box: [[60, -100, 700], [140, 100, 790]] as [[number, number, number], [number, number, number]] },
      { path: "/a/pallet/plate", box: [[-140, -160, 800], [180, 160, 820]] as [[number, number, number], [number, number, number]] },
    ];
    const text = timelineNow(null, { id: "p001", proposal: carrying }, parts)!;
    expect(text).toContain("- out: Pallet 1 (pallet1) passes to away (out of the machine, out of sight); after down; 0.4 s (a guess), at 2.6 to 3 s; set by Kinora");
    expect(text).toContain("What holds what (worked out from the steps, as the 3D view plays them");
    expect(text).toContain("- Pop-up (popup) lifts what stands on it from 10 mm of its travel: under that it moves alone, and on its way back it sets the thing down at that point.");
    expect(text).toContain("- Pallet 1 (pallet1): starts on top with its middle at [20, 0, 810] mm; from 1.1 s on popup (as popup passes its meeting point); from 2.5 s on top (as popup passes its meeting point); from 2.6 s on away (step out); ends away.");
    // Without the part list it still says who holds it, by the pass steps alone.
    expect(timelineNow(null, { id: "p001", proposal: carrying })).toContain("from 2.6 s on away (step out); ends away. Its place is not known yet");
    // A second pallet set down at the station the first one rides to: two things in one place.
    const crowded: Proposal = {
      ...carrying,
      groups: [...carrying.groups, { id: "pallet2", name: "Pallet 2", parts: ["/a/spare"], evidence: "a plate", sure: "high", kind: "carried" }],
      cycle: [...carrying.cycle, { id: "set", do: "pass", thing: "pallet2", to: "top", at: "Station 1", start: { with: "in" }, time: 0.4, why: "set down" }],
    };
    const spare = { path: "/a/spare", box: [[2000, -160, 0], [2320, 160, 40]] as [[number, number, number], [number, number, number]] };
    expect(timelineNow(null, { id: "p001", proposal: crowded }, [...parts, spare])).toContain("- Wrong: from 0 s Pallet 1 (pallet1) and Pallet 2 (pallet2) stand in the same place. Move one on, or pass it away, before the other comes.");
  });

  it("says that a thing on another carried thing goes wherever that goes", () => {
    const groups: Proposal["groups"] = [
      { id: "pallet1", name: "Pallet 1", parts: ["/a/pallet"], evidence: "a plate", sure: "high", kind: "carried", on: "top" },
      { id: "part", name: "Part", parts: ["/a/part"], evidence: "on the plate", sure: "high", kind: "carried", on: "pallet1" },
    ];
    const cycle: Proposal["cycle"] = [{ id: "in", do: "run", belt: "top", start: { first: true }, time: 1, why: "in" }];
    const text = timelineNow(null, { id: "p001", proposal: { ...proposal, groups, cycle } })!;
    expect(text).toContain("a thing on another carried thing goes wherever that goes");
    expect(text).toContain("- Part (part): starts on pallet1, moving with it; ends on pallet1, moving with it.");
  });

  it("says that a pusher leaves what it pushed where it pushed it", () => {
    const groups: Proposal["groups"] = [{ id: "pusher", name: "Pusher", parts: ["/a/rod"], evidence: "a rod", sure: "high", kind: "slide", axis: [1, 0, 0], travel: 100, modelledAt: 0, carries: { from: 20, way: "pushes" } }];
    const text = timelineNow(null, { id: "p001", proposal: { ...proposal, groups, cycle: [] } })!;
    expect(text).toContain("- Pusher (pusher) pushes what it meets from 20 mm of its travel: under that it moves alone, and it leaves the thing where it pushed it the moment it starts back.");
  });

  it("says that a belt mounted on a lift moves with it", () => {
    const belts = [{ ...proposal.belts[0], on: "stop1" }];
    const text = timelineNow(null, { id: "p001", proposal: { ...proposal, belts, cycle: [] } })!;
    expect(text).toContain("- Top belt (top) is mounted on stop1 and moves with it.");
  });

  it("says a belt's speed, where a group starts, that a table spins, what a pulley turns with, and where a copy stands", () => {
    const machine: Proposal = {
      ...proposal,
      belts: [{ ...proposal.belts[0], speed: 200 }],
      groups: [
        { id: "stop1", name: "Stopper 1", parts: ["/a/rod"], evidence: "a rod", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 20, modelledAt: 0, startsAt: 20 },
        { id: "turn1", name: "Index table", parts: ["/a/table"], evidence: "round", sure: "medium", kind: "turn", axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0, spins: true },
        { id: "pulley", name: "Pulley", parts: ["/a/pulley"], evidence: "round", sure: "high", kind: "turn", axis: [0, 1, 0], origin: [0, 0, 0], travel: 360, modelledAt: 0, drivenBy: { belt: "top", diameter: 50 } },
        { id: "pallet1", name: "Pallet 1", parts: ["/a/pallet"], evidence: "a plate", sure: "high", kind: "carried", on: "top", copies: [{ id: "pallet2", at: "Station 1" }] },
      ],
      cycle: [
        { id: "run", do: "run", belt: "top", to: "Station 1", start: { first: true }, time: 2, why: "in" },
        { id: "turn", do: "move", group: "turn1", to: 90, start: { first: true }, time: 1, why: "index" },
      ],
    };
    const parts = [{ path: "/a/pallet/plate", box: [[-140, -160, 800], [180, 160, 820]] as [[number, number, number], [number, number, number]] }];
    const check = checkText(mergeProposal(null, "p001", machine), parts);
    expect(check.split("\n").slice(1)).toEqual([
      "- Top belt (top) runs at 200 mm/s: each thing on it goes at that speed and waits at its station once it gets there.",
      "- Stopper 1 (stop1) starts the cycle at 20 mm; the drawing shows it at 0 mm.",
      "- Index table (turn1) spins: it has no end stop, so its moves may go on past 360 degrees.",
      "- Pulley (pulley) turns with top: 360 degrees for each 157.08 mm it runs. It needs no steps.",
      "- Pallet 1 (pallet1): starts on top with its middle at [20, 0, 810] mm; ends on top at Station 1.",
      "- Pallet 1 (copy 1) (pallet2): starts on top at Station 1; ends on top at Station 1. A copy of pallet1, not in the drawing: it starts at Station 1.",
    ]);
    // The same lines close the timeline Kinora reads, so it never has two stories.
    expect(timelineNow(null, { id: "p001", proposal: machine }, parts)).toContain(check);
  });

  it("says what a pin joins, and where it takes a group past its travel", () => {
    const at = { evidence: "a cylinder on a swivel flange", sure: "high" as const };
    const machine: Proposal = {
      belts: [],
      stations: [],
      groups: [
        { ...at, id: "lever", name: "Lever", parts: ["/a/lever"], kind: "turn", axis: [0, 0, 1], origin: [0, -42.9, 0], travel: 90, modelledAt: 0 },
        { ...at, id: "body", name: "Cylinder body", parts: ["/a/body"], kind: "turn", axis: [0, 0, 1], origin: [68, -288.5, 0], travel: 10, modelledAt: 0 },
        { ...at, id: "rod", name: "Rod", parts: ["/a/rod"], kind: "slide", axis: [-16, 215.7, 0], travel: 80, modelledAt: 0, on: "body", pinnedTo: { group: "lever", at: [52, -72.8, 0] } },
      ],
      cycle: [
        { id: "out", do: "move", group: "rod", to: 80, profile: "air", start: { first: true }, time: 1, why: "pushes the lever" },
        { id: "back", do: "move", group: "rod", to: 0, profile: "air", start: { after: "out" }, time: 1, why: "pulls it back" },
      ],
    };
    expect(checkText(mergeProposal(null, "p001", machine)).split("\n").slice(1)).toEqual([
      "- Rod (rod) is mounted on body and moves with it.",
      "- Rod (rod) is pinned to lever at [52, -73, 0] mm: steps move one group of the loop the pin closes, and the pin moves the other two so the point stays joined. They need no steps and no startsAt.",
      "- Wrong: the pin takes Cylinder body (body) to -2.38 degrees as Rod (rod) reaches 31 mm, past its travel of 0 to 10 degrees. Give it more travel, or draw it where it stands (modelledAt).",
    ]);
  });

  it("names the parts that turn see-through for a step, and whether the engineer accepted them", () => {
    const motion = mergeProposal(null, "p001", proposal);
    motion.steps[1] = { ...motion.steps[1]!, seeThrough: { parts: ["/a/guard"], why: "hides it", accepted: false } };
    expect(timelineNow(motion)).toContain("1 part turns see-through while it plays (proposed, not accepted yet)");
  });
});

it("says what the other cycles use, also what only rides along", () => {
  const motion = mergeProposal(null, "p001", { ...proposal, groups: [...proposal.groups, { id: "pallet", name: "Pallet", parts: ["/a/pallet"], evidence: "on the belt", sure: "high", kind: "carried", on: "top" }] });
  const two = changeCycles(motion, [{ change: "add", cycle: { id: "c2", name: "Reject", steps: [] }, at: 1 }]);
  expect(cyclesText(two!, "c2")).toContain('- "Cycle 1": 2 steps, 1 s, uses top, stop1, pallet\n');
  expect(cyclesText(motion, "c1")).toBeUndefined();
});

describe("the steps you chose", () => {
  it("go to Kinora with their own fields and when they run, before your words, and only steps that are there", () => {
    const motion = mergeProposal(null, "p001", proposal);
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

  it("names what the engineer points at by number: one copy of a part or sub-assembly with where it sits, and a group by its id", () => {
    const motion = mergeProposal(null, "p001", proposal);
    expect(chosenRefsText([{ n: 1, words: "Pallet:6", path: "/line/Pallet:6" }], [], motion)).toBeUndefined();
    const text = chosenRefsText([{ n: 1, words: "Pallet:6", path: "/line/Pallet:6" }], [{ n: 2, words: "Stopper 1", mover: "stop1" }, { n: 3, words: "Top belt", mover: "top" }], motion, [{ path: "/line/Pallet:6/Plate:1", box: [[0, 0, 0], [100, 40, 10]] }, { path: "/line/Pallet:6/Pin:1", box: [[40, 10, 10], [60, 30, 20]] }, { path: "/line/Pallet:60", box: [[900, 0, 0], [999, 40, 20]] }])!;
    expect(text.split("\n").slice(1, 4)).toEqual(["- @1: the part /line/Pallet:6, its middle at [50, 20, 10] mm in the drawing", "- @2: Stopper 1 (stop1), a moving group", "- @3: Top belt (top), a belt"]);
    expect(text).toContain("This message is about @2, @3.");
  });
});
