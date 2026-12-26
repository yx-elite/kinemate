import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type MotionStep, MoveProfile, Proposal, timing } from "./ai-run.ts";
import type { UpdateQuestion } from "./keep-work.ts";
import { acceptSteps, along, applyChanges, changesBetween, changesOf, draftOf, editStep, EMPTY_MOTION, kinoraChange, mergeProposal, MotionFile, motionStamp, moveFrom, moveSpeeds, moveTime, PROFILES, sameStep, speedAt, standsAt, undoChanges, waitingOn } from "./motion.ts";

/** The sample conveyor the proposal tests use: a belt brings a pallet in, a stopper drops, an arm swings out with it. */
const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = mergeProposal(null, "p001", proposal);

describe("mergeProposal with nothing saved", () => {
  it("keeps what Kinora found and turns its draft cycle into steps it set, with guessed times", () => {
    expect(MotionFile.parse(motion)).toEqual(motion);
    expect(motion).toMatchObject({ fromProposal: "p001", belts: proposal.belts, groups: proposal.groups, stations: proposal.stations });
    expect(motion.steps[1]).toEqual({ id: "s2", do: "move", group: "stop1", to: 0, profile: "smooth", start: { after: "s1", wait: 0.2 }, time: 0.3, by: "kinora", why: "Lets the pallet go", guess: true });
    expect(motion.steps.every((found) => found.by === "kinora" && found.guess)).toBe(true);
  });
});

describe("draftOf", () => {
  it("plays the newest proposal merged into the saved motion until it is the one accepted", () => {
    expect(draftOf(null, { id: "p001", proposal })).toEqual(motion);
    expect(draftOf(motion, { id: "p001", proposal })).toBeNull();
    expect(draftOf(motion, { id: "p002", proposal })).toEqual(mergeProposal(motion, "p002", proposal));
    expect(draftOf(motion, undefined)).toBeNull();
  });
});

describe("motionStamp", () => {
  it("is the same for the same motion in any key order, and changes with any change", () => {
    const reordered = Object.fromEntries(Object.entries(structuredClone(motion)).reverse()) as MotionFile;
    expect(motionStamp(reordered)).toBe(motionStamp(motion));
    expect(motionStamp(null)).toBe(motionStamp(EMPTY_MOTION));
    expect(motionStamp({ ...motion, target: 4 })).not.toBe(motionStamp(motion));
    expect(motionStamp({ ...motion, steps: motion.steps.map((step, at) => (at === 0 ? { ...step, time: step.time + 0.01 } : step)) })).not.toBe(motionStamp(motion));
  });
});

describe("MotionFile", () => {
  it("refuses what doesn't fit together, in plain words", () => {
    const loop = structuredClone(motion);
    loop.steps[0].start = { after: "s3" };
    expect(MotionFile.safeParse(loop).error?.issues.map((issue) => issue.message)).toEqual(["Steps wait for each other in a loop: s1 → s3 → s2 → s1."]);
    const nowhere = structuredClone(motion);
    nowhere.steps[0] = { ...nowhere.steps[0], do: "run", belt: "top", to: "Station 9" } as MotionStep;
    expect(MotionFile.safeParse(nowhere).error?.issues.map((issue) => issue.message)).toEqual(['Step "s1" runs to "Station 9", which is not a station.']);
  });

  it("refuses an own profile that speeds up and slows down for more than the whole move", () => {
    const steep = structuredClone(motion);
    steep.steps[1] = { ...steep.steps[1], profile: { speedUp: 0.7, slowDown: 0.5 } } as MotionStep;
    expect(MotionFile.safeParse(steep).success).toBe(false);
  });
});

describe("timing", () => {
  it("starts each step by its rule, adds the waits, and finds the cycle time and the longest chain", () => {
    const { times, cycle, chain } = timing(motion.steps);
    expect(times.get("s1")).toEqual({ start: 0, end: 3 });
    expect(times.get("s2")!.start).toBeCloseTo(3.2);
    expect(times.get("s3")!.start).toBeCloseTo(3.2);
    expect(cycle).toBeCloseTo(4.2);
    // The arm swings with the stopper, so the stopper's own time doesn't count: the belt, then the arm.
    expect(chain).toEqual(["s1", "s3"]);
  });

  it("gives nothing for no steps, and still ends when a rule waits for itself", () => {
    expect(timing([])).toEqual({ times: new Map(), cycle: 0, chain: [] });
    expect(timing([{ id: "a", start: { after: "a" }, time: 1 }]).cycle).toBe(1);
  });

  it("works out 300 steps in a chain in well under a frame", () => {
    const steps = Array.from({ length: 300 }, (_, n) => ({ id: `s${n}`, start: n === 0 ? { first: true as const } : { after: `s${n - 1}` }, time: 0.5 }));
    const began = performance.now();
    const { cycle, chain } = timing(steps);
    const took = performance.now() - began;
    expect(cycle).toBe(150);
    expect(chain).toHaveLength(300);
    expect(took).toBeLessThan(16);
  });
});

describe("along", () => {
  it("starts at 0, ends at 1 and only goes forward, for every named profile", () => {
    for (const profile of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
      const points = Array.from({ length: 101 }, (_, n) => along(n / 100, profile));
      expect(points[0]).toBeCloseTo(0);
      expect(points[100]).toBeCloseTo(1);
      expect(points.every((point, n) => n === 0 || point >= points[n - 1])).toBe(true);
    }
    expect(along(0.5, "even")).toBeCloseTo(0.5);
    expect(along(0.5, "smooth")).toBeCloseTo(0.5);
  });

  it("is slow at the start and end of a smooth move, and holds 0 and 1 outside the move", () => {
    expect(along(0.1, "smooth")).toBeLessThan(0.1);
    expect(along(0.9, "smooth")).toBeGreaterThan(0.9);
    expect(along(-1, "air")).toBe(0);
    expect(along(2, "air")).toBe(1);
  });

  it("only bends a soft ramp: it takes the same time and gets as far, but starts and ends gently", () => {
    const straight = { speedUp: 0.4, slowDown: 0.2 };
    const soft = { ...straight, soft: 1 };
    expect(along(0.4, soft)).toBeCloseTo(along(0.4, straight));
    expect(along(0.8, soft)).toBeCloseTo(along(0.8, straight));
    expect(along(0.1, soft)).toBeLessThan(along(0.1, straight));
    expect(speedAt(0.04, straight)).toBeCloseTo(0.1);
    expect(speedAt(0.04, soft)).toBeLessThan(0.1);
    expect(speedAt(0.2, soft)).toBeCloseTo(0.5);
    expect(speedAt(0.5, soft)).toBe(1);
    expect(speedAt(0.9, soft)).toBeCloseTo(0.5);
    expect(MoveProfile.safeParse(soft).success).toBe(true);
    expect(MoveProfile.safeParse({ ...straight, soft: 2 }).success).toBe(false);
  });
});

describe("moveSpeeds", () => {
  it("gives the top speed and how fast the move speeds up", () => {
    expect(moveSpeeds(100, 1, "even")).toEqual({ top: 100, speedUp: 0 });
    const smooth = moveSpeeds(100, 1, "smooth");
    expect(smooth.top).toBeCloseTo(100 / 0.6);
    // Smooth is an S-curve: half as fast again in the middle of its ramp as a straight ramp.
    expect(smooth.speedUp).toBeCloseTo((100 / 0.6 / 0.4) * 1.5);
    expect(moveSpeeds(100, 1, { speedUp: 0.4, slowDown: 0.4 })).toEqual({ top: smooth.top, speedUp: smooth.top / 0.4 });
    // A top speed gives back the time.
    expect(moveTime(100, smooth.top, "smooth")).toBeCloseTo(1);
  });
});

describe("changes", () => {
  it("puts a step in place of the one with its id and sets the target, and refuses a step no file has", () => {
    const later = { ...motion.steps[1], time: 0.5, by: "you" as const, guess: undefined };
    const changed = applyChanges(motion, [{ change: "step", step: later }, { change: "target", target: 4 }]);
    expect(changed.steps[1]).toEqual(later);
    expect(changed.target).toBe(4);
    expect(applyChanges(changed, [{ change: "target", target: null }])).not.toHaveProperty("target");
    expect(motion.steps[1].time).toBe(0.3);
    expect(() => applyChanges(motion, [{ change: "step", step: { ...later, id: "s9" } }])).toThrow('The motion has no step "s9".');
  });

  it("finds the changes between two files both ways, so undo and redo take the same path as an edit", () => {
    const changed = applyChanges(motion, [{ change: "step", step: { ...motion.steps[2], time: 2 } }, { change: "target", target: 4 }]);
    expect(applyChanges(changed, changesBetween(changed, motion))).toEqual(motion);
    expect(applyChanges(motion, changesBetween(motion, changed))).toEqual(changed);
    expect(changesBetween(motion, motion)).toEqual([]);
  });

  it("undoes an approval through the same changes, and redoes it", () => {
    const approved = applyChanges(motion, [{ change: "step", step: { ...motion.steps[1], approved: { by: "Ana", at: "2026-12-13T09:00:00.000Z" } } }]);
    const back = applyChanges(approved, changesBetween(approved, motion));
    expect(back).toEqual(motion);
    expect(back.steps[1].approved).toBeUndefined();
    expect(applyChanges(back, changesBetween(back, approved)).steps[1].approved).toEqual({ by: "Ana", at: "2026-12-13T09:00:00.000Z" });
  });

  it("adds a step at its place and takes one away, and undo and redo find those too", () => {
    const extra = { ...motion.steps[1], id: "s4", to: 20, start: { after: "s3" } } as MotionStep;
    const added = applyChanges(motion, [{ change: "add", step: extra, at: 1 }]);
    expect(added.steps.map((found) => found.id)).toEqual(["s1", "s4", "s2", "s3"]);
    expect(() => applyChanges(added, [{ change: "add", step: extra }])).toThrow('The motion already has a step "s4".');
    const removed = applyChanges(added, [{ change: "remove", id: "s2" }, { change: "step", step: { ...motion.steps[2], start: { first: true } } }]);
    expect(removed.steps.map((found) => found.id)).toEqual(["s1", "s4", "s3"]);
    expect(() => applyChanges(removed, [{ change: "remove", id: "s2" }])).toThrow('The motion has no step "s2".');
    expect(applyChanges(removed, changesBetween(removed, motion))).toEqual(motion);
    expect(applyChanges(motion, changesBetween(motion, removed))).toEqual(removed);
    // From nothing and back: what moves and the proposal taken whole go with it.
    expect(applyChanges(EMPTY_MOTION, changesBetween(EMPTY_MOTION, motion))).toEqual(motion);
    expect(applyChanges(motion, changesBetween(motion, EMPTY_MOTION))).toEqual(EMPTY_MOTION);
  });

  it("ticks off what an update left to check, undoes it, and keeps it under a proposal while its things are there", () => {
    const ask = (thing: string): UpdateQuestion => ({ id: `joins:${thing}`, things: [thing], asks: "joins", parts: ["Line/Sensor:1"], suggested: thing });
    const updated = MotionFile.parse({ ...motion, toCheck: [ask("stop1"), ask("top")] });
    const [stop, belt] = updated.toCheck!;
    const checked = applyChanges(updated, [{ change: "toCheck", toCheck: [belt!] }]);
    expect(checked).toEqual({ ...motion, toCheck: [belt] });
    expect(applyChanges(checked, [{ change: "toCheck", toCheck: [] }])).toEqual(motion);
    expect(applyChanges(checked, changesBetween(checked, updated))).toEqual(updated);
    expect(applyChanges(updated, changesBetween(updated, motion))).toEqual(motion);

    const smaller = { ...proposal, groups: proposal.groups.filter(({ id }) => id !== "stop1"), cycle: [] };
    expect(mergeProposal(updated, "p002", proposal).toCheck).toEqual([stop, belt]);
    expect(mergeProposal(updated, "p002", smaller).toCheck).toEqual([belt]);
    // Taking its steps one by one ends the same way as Accept all.
    expect(acceptSteps(MotionFile.parse({ ...updated, steps: [] }), mergeProposal({ ...updated, steps: [] }, "p002", smaller), []).toCheck).toEqual([belt]);

    // Where a slide must stop is about a hand-over: without its thing or its step, nothing is left to check.
    const reach = { id: "reach:take:stop1", things: ["stop1"], asks: "reach" as const, does: "takes" as const, thing: "pallet", passes: ["take"], steps: [], travel: 20, to: 0, off: [3, 0, 0] as [number, number, number], suggested: 0 };
    const pallet = { id: "pallet", name: "Pallet", parts: ["Line/Pallet"], evidence: "It stands on the belt.", sure: "high" as const, kind: "carried" as const };
    const take = { id: "take", do: "pass" as const, thing: "pallet", to: "stop1", start: { first: true as const }, time: 0.1, why: "It takes the pallet." };
    const handsOver = { ...proposal, groups: [...proposal.groups, pallet], cycle: [...proposal.cycle, take] };
    const asked = { ...motion, toCheck: [reach] };
    expect(mergeProposal(asked, "p002", handsOver).toCheck).toEqual([reach]);
    expect(mergeProposal(asked, "p002", { ...handsOver, cycle: proposal.cycle }).toCheck).toBeUndefined();
    expect(mergeProposal(asked, "p002", proposal).toCheck).toBeUndefined();
  });

  it("says where a group stands as a move starts, and which steps would wait in a loop", () => {
    const { times } = timing(motion.steps);
    // The stopper is drawn up, at 20 mm; a second move of it starts where the first left it.
    expect(moveFrom(motion, times, "s2")).toBe(20);
    const twice = { ...motion, steps: [...motion.steps, { ...motion.steps[1], id: "s4", to: 20, start: { after: "s2" } } as MotionStep] };
    expect(moveFrom(twice, timing(twice.steps).times, "s4")).toBe(0);
    // At a moment: where the last move that started before it goes.
    expect(standsAt(twice, timing(twice.steps).times, "stop1", times.get("s2")!.start)).toBe(20);
    expect(standsAt(twice, timing(twice.steps).times, "stop1", times.get("s2")!.start + 0.01)).toBe(0);
    expect([...waitingOn(motion.steps, "s1")].sort()).toEqual(["s1", "s2", "s3"]);
    expect([...waitingOn(motion.steps, "s3")]).toEqual(["s3"]);
  });
});

describe("timing with a first step that waits", () => {
  it("starts it at its wait", () => {
    expect(timing([{ id: "a", start: { first: true, wait: 0.5 }, time: 1 }]).times.get("a")).toEqual({ start: 0.5, end: 1.5 });
  });
});

describe("approvals", () => {
  const approved = { by: "Ada", at: "2026-12-13T09:00:00.000Z" };

  it("takes the approval away when you change a step's time, travel or profile, and keeps it when you move its start", () => {
    const step = { ...motion.steps[1], approved } as MotionStep;
    expect(editStep(step, { ...step, start: { first: true, wait: 1 } }).approved).toEqual(approved);
    expect(editStep(step, { ...step, time: 2 })).not.toHaveProperty("approved");
    expect(editStep(step, { ...step, to: 5 } as MotionStep)).not.toHaveProperty("approved");
    expect(editStep(step, { ...step, profile: "even" } as MotionStep)).not.toHaveProperty("approved");
    // Approving and confirming a guess change nothing it guards.
    expect(editStep(motion.steps[1], step).approved).toEqual(approved);
  });

  it("keeps the approval you give a draft step that differs from the saved one", () => {
    const saved: MotionFile = { ...motion, fromProposal: "p000", steps: motion.steps.map((found) => (found.id === "s2" ? { ...found, time: 1 } : found)) };
    const draft = { ...motion, steps: motion.steps.map((found) => (found.id === "s2" ? { ...found, time: 2 } : found)) };
    const next = acceptSteps(saved, draft, ["s2"], approved);
    // As the timeline saves it: each step through editStep, from the saved step.
    const made = changesBetween(saved, next).map((one) => (one.change === "step" ? { ...one, step: editStep(saved.steps.find((found) => found.id === one.step.id), one.step) } : one));
    expect(applyChanges(saved, made).steps[1]).toMatchObject({ time: 2, approved });
    // An approval carried over from before still goes when the time changes.
    const held = { ...saved.steps[1], approved } as MotionStep;
    expect(editStep(held, { ...held, time: 2 })).not.toHaveProperty("approved");
    expect(editStep(held, { ...held, time: 2, approved: { by: "Ada", at: "2026-12-13T10:00:00.000Z" } }).approved).toEqual({ by: "Ada", at: "2026-12-13T10:00:00.000Z" });
  });

  it("merges a new proposal over the saved motion: kept steps stay yours, approved steps hold, Kinora's changes show as its guesses", () => {
    const saved: MotionFile = { ...motion, target: 4, steps: motion.steps.map((found) => (found.id === "s2" ? ({ ...found, approved, profile: "air", by: "you", guess: undefined } as MotionStep) : found)) };
    delete saved.steps[1].guess;
    const cycle = structuredClone(proposal.cycle);
    cycle[1] = { ...cycle[1], time: 9, start: { first: true } }; // changes approved s2's time and start
    cycle[2] = { ...cycle[2], time: 2 }; // changes s3
    const draft = mergeProposal(saved, "p002", { ...proposal, cycle });
    expect(draft).toMatchObject({ fromProposal: "p002", target: 4 });
    expect(draft.steps[0]).toBe(saved.steps[0]);
    // The approved step keeps its time and approval; only its start moves.
    expect(draft.steps[1]).toEqual({ ...saved.steps[1], start: { first: true } });
    expect(draft.steps[2]).toMatchObject({ id: "s3", time: 2, by: "kinora", guess: true });
    // With the engineer's yes, Kinora's change goes through, without the approval.
    const allowed = mergeProposal(saved, "p002", { ...proposal, cycle, allowed: [{ id: "s2", at: approved.at }] });
    expect(allowed.steps[1]).toMatchObject({ time: 9, by: "kinora", profile: "air" });
    expect(allowed.steps[1]).not.toHaveProperty("approved");
    // A yes the engineer gave an older approval of the step, or a plain id from an older file, lets nothing through.
    for (const stale of [[{ id: "s2", at: "2026-12-12T09:00:00.000Z" }], ["s2"]]) expect(mergeProposal(saved, "p002", { ...proposal, cycle, allowed: stale }).steps[1]).toEqual({ ...saved.steps[1], start: { first: true } });
    // The group the held step moves keeps the travel the engineer approved it with; with a yes it takes Kinora's.
    const longer = { ...proposal, cycle, groups: proposal.groups.map((group) => (group.id === "stop1" ? { ...group, travel: 40 } : group)) };
    const stop1 = (made: MotionFile) => made.groups.find((group) => group.id === "stop1");
    expect(stop1(mergeProposal(saved, "p002", longer))).toEqual(stop1(saved));
    expect(stop1(mergeProposal(saved, "p002", { ...longer, allowed: [{ id: "s2", at: approved.at }] }))).toMatchObject({ travel: 40 });
    // An approved step the proposal leaves out stays.
    expect(mergeProposal(saved, "p003", { ...proposal, cycle: cycle.filter((found) => found.id !== "s2").map((found) => (found.id === "s3" ? { ...found, start: { first: true as const } } : found)) }).steps.map((found) => found.id)).toEqual(["s1", "s3", "s2"]);
  });

  it("accepts steps one by one, approved, and once all are taken the draft is the motion", () => {
    const draft = mergeProposal(null, "p001", proposal);
    const first = acceptSteps(null, draft, ["s1"], approved);
    expect(MotionFile.parse(first)).toEqual(first);
    expect(first).not.toHaveProperty("fromProposal");
    expect(first.steps).toEqual([{ ...draft.steps[0], approved }]);
    expect(first.groups).toEqual(proposal.groups);
    const next = mergeProposal(first, "p001", proposal);
    expect(next.steps[0].approved).toEqual(approved);
    const all = acceptSteps(first, next, ["s2", "s3"]);
    expect(all).toEqual({ ...draft, steps: [{ ...draft.steps[0], approved }, draft.steps[1], draft.steps[2]] });
    // Undo goes back through the same changes.
    expect(applyChanges(all, changesBetween(all, first))).toEqual(first);
    // A step comes with the step it waits for, unapproved, so the file still fits together.
    const second = acceptSteps(null, draft, ["s2"], approved);
    expect(MotionFile.parse(second).steps).toEqual([draft.steps[0], { ...draft.steps[1], approved }]);
    // One that is approved already keeps who approved it, and when.
    const ben = { by: "Ben", at: "2026-12-14T09:00:00.000Z" };
    expect(acceptSteps(first, next, ["s1", "s2"], ben).steps.map((found) => found.approved)).toEqual([approved, ben]);
  });
});

describe("Kinora's changes to the saved motion", () => {
  const approved = { by: "Ada", at: "2026-12-13T09:00:00.000Z" };
  const saved: MotionFile = { ...motion, steps: motion.steps.map((found) => (found.id === "s2" ? ({ ...found, approved, by: "you", profile: "air" } as MotionStep) : found)) };
  const cycleStep = (id: string) => ({ ...proposal.cycle.find((found) => found.id === id)! });

  it("makes only the steps it names Kinora's, with its reason, and keeps an approved step's own fields when only its start moves", () => {
    const s3 = { ...cycleStep("s3"), time: 0.5, why: "The arm is light." };
    const s2 = { ...cycleStep("s2"), start: { first: true as const } };
    const { changes, steps } = kinoraChange(saved, { format: 1, why: "Faster.", steps: [{ id: "s3", step: s3 }, { id: "s2", step: s2 }] });
    expect(steps.map((found) => found.id)).toEqual(["s3", "s2"]);
    expect(steps[0].after).toMatchObject({ id: "s3", time: 0.5, by: "kinora", why: "The arm is light.", guess: true, profile: "smooth" });
    expect(steps[1].after).toEqual({ ...saved.steps[1], start: { first: true } });
    const next = MotionFile.parse(applyChanges(saved, changes));
    expect(next.steps[2].time).toBe(0.5);
    expect(next.steps[1].approved).toEqual(approved);
  });

  it("keeps who set an unapproved step, and its time, when only its start moves", () => {
    const mine: MotionFile = { ...motion, steps: motion.steps.map((found) => (found.id === "s3" ? ({ ...found, by: "you", guess: undefined, profile: "air" } as MotionStep) : found)) };
    const s3 = { ...cycleStep("s3"), start: { first: true as const }, why: "Sooner." };
    const { steps } = kinoraChange(mine, { format: 1, why: "Sooner.", steps: [{ id: "s3", step: s3 }] });
    expect(steps[0].after).toEqual({ ...mine.steps[2], start: { first: true } });
  });

  it("refuses an approved step's time or its removal without the engineer's yes, in the words the tool box uses", () => {
    const faster = { ...cycleStep("s2"), time: 0.1 };
    expect(() => kinoraChange(saved, { format: 1, why: "Faster.", steps: [{ id: "s2", step: faster }] })).toThrow('Step "s2" is approved by the engineer. You may only move its start, not change "time". Ask first with ask_to_change_approved.');
    expect(() => kinoraChange(saved, { format: 1, why: "Not needed.", steps: [{ id: "s2", step: null }] })).toThrow("You can't remove it.");
    const allowed = kinoraChange(saved, { format: 1, why: "Faster.", steps: [{ id: "s2", step: faster }], allowed: [{ id: "s2", at: approved.at }] });
    // A yes to an approval the engineer has since given again counts for nothing.
    expect(() => kinoraChange(saved, { format: 1, why: "Faster.", steps: [{ id: "s2", step: faster }], allowed: [{ id: "s2", at: "2026-12-12T09:00:00.000Z" }] })).toThrow("not change");
    expect(allowed.steps[0].after).toMatchObject({ time: 0.1, by: "kinora" });
    expect(allowed.steps[0].after).not.toHaveProperty("approved");
    expect(() => kinoraChange(saved, { format: 1, why: "?", steps: [{ id: "s9", step: null }] })).toThrow('There is no step "s9" to remove.');
  });

  it("proposes parts to turn see-through on a step, and a later change of Kinora's keeps them", () => {
    const { steps } = kinoraChange(saved, { format: 1, why: "The guard hides the arm.", seeThrough: { step: "s3", parts: ["Line/Guard:1"] } });
    expect(steps[0].after?.seeThrough).toEqual({ parts: ["Line/Guard:1"], why: "The guard hides the arm.", accepted: false });
    const withGlass = MotionFile.parse(applyChanges(saved, changesOf(saved, steps)));
    const later = kinoraChange(withGlass, { format: 1, why: "Faster.", steps: [{ id: "s3", step: { ...cycleStep("s3"), time: 0.4 } }] });
    expect(later.steps[0].after?.seeThrough?.parts).toEqual(["Line/Guard:1"]);
  });

  it("takes changes back, oldest before first, but never over a step changed since", () => {
    const added = { id: "s4", do: "run" as const, belt: "top", start: { after: "s3" }, time: 1, why: "Sends the pallet on." };
    const first = kinoraChange(saved, { format: 1, why: "One.", steps: [{ id: "s3", step: { ...cycleStep("s3"), time: 0.5 } }, { id: "s4", step: added }] });
    const once = MotionFile.parse(applyChanges(saved, first.changes));
    const second = kinoraChange(once, { format: 1, why: "Two.", steps: [{ id: "s3", step: { ...cycleStep("s3"), time: 0.4 } }] });
    const twice = MotionFile.parse(applyChanges(once, second.changes));
    // Undo all: s3 goes back to how it was before the first change, and the step Kinora added goes.
    const all = undoChanges(twice, [...first.steps, ...second.steps]);
    expect(all.clashes).toEqual([]);
    expect(MotionFile.parse(applyChanges(twice, all.changes))).toEqual(saved);
    // Undo of the newest only.
    expect(applyChanges(twice, undoChanges(twice, second.steps).changes).steps[2].time).toBe(0.5);
    // The engineer changed s3 since: nothing may be undone.
    const yours = applyChanges(twice, [{ change: "step", step: { ...twice.steps[2], time: 2, by: "you" } }]);
    expect(undoChanges(yours, [...first.steps, ...second.steps])).toEqual({ changes: [], clashes: ["s3"] });
    // The engineer changed s3 between Kinora's two changes: Undo all would lose that edit, so it is
    // refused, and Undo of the newest alone puts the engineer's version back.
    const edited = MotionFile.parse(applyChanges(once, [{ change: "step", step: { ...once.steps[2], time: 3, by: "you" } }]));
    const after = kinoraChange(edited, { format: 1, why: "Two.", steps: [{ id: "s3", step: { ...cycleStep("s3"), time: 0.4 } }] });
    const later = MotionFile.parse(applyChanges(edited, after.changes));
    expect(undoChanges(later, [...first.steps, ...after.steps]).clashes).toEqual(["s3"]);
    expect(applyChanges(later, undoChanges(later, after.steps).changes).steps[2]).toEqual(edited.steps[2]);
    // Steps read back from a file compare the same, whatever order their fields come in.
    expect(sameStep(JSON.parse(JSON.stringify({ ...twice.steps[2] })), Object.fromEntries(Object.entries(twice.steps[2]).reverse()) as MotionStep)).toBe(true);
  });

  it("changes only a group's mount and carrying, and Undo puts them back unless the group changed since", () => {
    const groupOf = (file: MotionFile, id: string) => file.groups.find((found) => found.id === id)!;
    const change = kinoraChange(saved, { format: 1, why: "It pushes the part off.", groups: [{ id: "stop1", carries: { from: 10, way: "pushes" } }, { id: "arm", on: "stop1" }] });
    expect(change.steps).toEqual([]);
    expect(change.groups).toEqual([
      { id: "stop1", before: {}, after: { carries: { from: 10, way: "pushes" } } },
      { id: "arm", before: {}, after: { on: "stop1" } },
    ]);
    const changed = MotionFile.parse(applyChanges(saved, change.changes));
    expect(groupOf(changed, "stop1")).toEqual({ ...groupOf(saved, "stop1"), carries: { from: 10, way: "pushes" } });
    expect(groupOf(changed, "arm")).toEqual({ ...groupOf(saved, "arm"), on: "stop1" });
    // Taking the mount away again clears it, and a hold it has already is no change at all.
    const cleared = kinoraChange(changed, { format: 1, why: "Free again.", groups: [{ id: "arm" }, { id: "stop1", carries: { from: 10, way: "pushes" } }] });
    expect(cleared.groups).toEqual([{ id: "arm", before: { on: "stop1" }, after: {} }]);
    expect(groupOf(MotionFile.parse(applyChanges(changed, cleared.changes)), "arm")).toEqual(groupOf(saved, "arm"));
    // Undo puts both groups back as they were.
    expect(MotionFile.parse(applyChanges(changed, undoChanges(changed, [], change.groups).changes))).toEqual(saved);
    // Changed since by the engineer: nothing is undone.
    const yours = { ...changed, groups: changed.groups.map((found) => (found.id === "stop1" ? { ...found, carries: { from: 12 } } : found)) };
    expect(undoChanges(yours, [], change.groups)).toEqual({ changes: [], clashes: ["stop1"] });
    // Changed by the engineer between two of Kinora's changes: Undo all of them is refused too.
    const again = kinoraChange(yours, { format: 1, why: "Further.", groups: [{ id: "stop1", carries: { from: 20, way: "pushes" } }] });
    expect(undoChanges(MotionFile.parse(applyChanges(yours, again.changes)), [], [...change.groups, ...again.groups]).clashes).toEqual(["stop1"]);
    // A group that isn't there, and a carried thing that would carry, are refused in words Kinora can act on.
    expect(() => kinoraChange(saved, { format: 1, why: "?", groups: [{ id: "lift9", on: "stop1" }] })).toThrow('There is no group or belt "lift9".');
    expect(() => kinoraChange(saved, { format: 1, why: "?", groups: [{ id: "pallets", carries: { from: 1 } }] })).toThrow('"pallets" is a carried thing, so "carries" can\'t be set on it. It takes "on" or "copies".');
    expect(() => kinoraChange(saved, { format: 1, why: "?", groups: [{ id: saved.belts[0].id, carries: { from: 1 } }] })).toThrow(`"${saved.belts[0].id}" is a belt, so "carries" can't be set on it. It takes "on" or "speed".`);
  });

  it("mounts a belt on a slide, and Undo takes it off again", () => {
    const belt = saved.belts[0].id;
    const change = kinoraChange(saved, { format: 1, why: "The short belt rides on the stop.", groups: [{ id: belt, on: "stop1" }] });
    expect(change.groups).toEqual([{ id: belt, before: {}, after: { on: "stop1" } }]);
    const changed = MotionFile.parse(applyChanges(saved, change.changes));
    expect(changed.belts[0]).toEqual({ ...saved.belts[0], on: "stop1" });
    expect(MotionFile.parse(applyChanges(changed, undoChanges(changed, [], change.groups).changes))).toEqual(saved);
  });
});
