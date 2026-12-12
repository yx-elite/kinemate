import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Proposal } from "./ai-run.ts";
import { along, applyChanges, changesBetween, MotionFile, motionFromProposal, type MotionStep, moveFrom, MoveProfile, moveSpeeds, PROFILES, speedAt, timing, waitingOn } from "./motion.ts";

/** The sample conveyor the proposal tests use: a belt brings a pallet in, a stopper drops, an arm swings out with it. */
const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = motionFromProposal("p001", proposal);

describe("motionFromProposal", () => {
  it("keeps what Kinora found and turns its draft cycle into steps it set, with guessed times", () => {
    expect(MotionFile.parse(motion)).toEqual(motion);
    expect(motion).toMatchObject({ fromProposal: "p001", belts: proposal.belts, groups: proposal.groups, stations: proposal.stations });
    expect(motion.steps[1]).toEqual({ id: "s2", do: "move", group: "stop1", to: 0, profile: "smooth", start: { after: "s1", wait: 0.2 }, time: 0.3, by: "kinora", why: "Lets the pallet go", guess: true });
    expect(motion.steps.every((found) => found.by === "kinora" && found.guess)).toBe(true);
  });
});

describe("MotionFile", () => {
  it("refuses what doesn't fit together, in plain words", () => {
    const loop = structuredClone(motion);
    loop.steps[0].start = { after: "s3" };
    expect(MotionFile.safeParse(loop).error?.issues.map((issue) => issue.message)).toEqual(["Steps wait for each other in a loop: s1 → s3 → s2 → s1."]);
    const nowhere = structuredClone(motion);
    nowhere.steps[0] = { ...nowhere.steps[0], do: "run", belt: "top", to: "Station 9" } as MotionStep;
    expect(MotionFile.safeParse(nowhere).error?.issues.map((issue) => issue.message)).toEqual(['Step "s1" runs to "Station 9", which is no station.']);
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

  it("says where a group stands as a move starts, and which steps would wait in a loop", () => {
    const { times } = timing(motion.steps);
    // The stopper is drawn up, at 20 mm; a second move of it starts where the first left it.
    expect(moveFrom(motion, times, "s2")).toBe(20);
    const twice = { ...motion, steps: [...motion.steps, { ...motion.steps[1], id: "s4", to: 20, start: { after: "s2" } } as MotionStep] };
    expect(moveFrom(twice, timing(twice.steps).times, "s4")).toBe(0);
    expect([...waitingOn(motion.steps, "s1")].sort()).toEqual(["s1", "s2", "s3"]);
    expect([...waitingOn(motion.steps, "s3")]).toEqual(["s3"]);
  });
});
