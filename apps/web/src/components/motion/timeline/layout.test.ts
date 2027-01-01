import { applyChanges, type MotionFile, motionProblems, timing } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { armsOf, newStep, nextEnd, nudged, phaseAt, phaseBoundaries, phaseWindow, removal, restingLast, rulerMarks, scrollAfterZoom, sectionsOf, startAt, startAtTime, stepBeside, stepOrder, stepsNear, tickEvery, zoomMost } from "./layout";

const finding = { evidence: "seen", sure: "high" } as const;
const motion: MotionFile = {
  format: 1,
  fromProposal: "p001",
  belts: [{ id: "top", name: "Top belt", parts: ["belt"], direction: [-1, 0, 0], surface: 900, ...finding }],
  groups: [
    { id: "stop1", name: "Stopper 1", kind: "slide", parts: ["stop1"], axis: [0, 0, 1], travel: 20, modelledAt: 0, ...finding },
    { id: "lift", name: "Pop-up", kind: "slide", parts: ["lift"], axis: [0, 0, 1], travel: 100, modelledAt: 0, ...finding },
    { id: "arm", name: "Arm", kind: "turn", parts: ["arm"], axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0, ...finding },
    { id: "pallet", name: "Pallet", kind: "carried", parts: ["pallet"], on: "top", ...finding },
  ],
  stations: [
    { name: "Lift", at: [1000, 0, 900] },
    { name: "Stop", at: [0, 0, 900] },
  ],
  steps: [
    { id: "run", do: "run", belt: "top", start: { first: true }, time: 2, by: "kinora" },
    { id: "stop-up", do: "move", group: "stop1", to: 20, profile: "air", start: { with: "run" }, time: 0.5, by: "kinora" },
    { id: "lift-up", do: "move", group: "lift", to: 100, profile: "smooth", start: { after: "run" }, time: 1, by: "kinora" },
    { id: "lift-down", do: "move", group: "lift", to: 0, profile: "smooth", start: { after: "lift-up", wait: 0.5 }, time: 1, by: "you" },
  ],
};
const { times } = timing(motion.steps);

/** A pulley that turns with `belt`. */
const pulley = (id: string, name: string, belt: string) => ({ id, name, kind: "turn" as const, parts: [id], axis: [0, 1, 0] as [number, number, number], origin: [0, 0, 0] as [number, number, number], travel: 360, modelledAt: 0, drivenBy: { belt, diameter: 60 }, ...finding });

describe("the timeline's rows", () => {
  it("puts the belts first, then each group under its nearest station, and what the machine carries last", () => {
    const middles = new Map([
      ["stop1", [20, 30, 850] as const],
      ["lift", [990, 0, 700] as const],
      ["arm", [980, 50, 1200] as const],
    ]);
    const sections = sectionsOf(motion, times, middles);
    expect(sections.map((section) => [section.name, section.rows.map((row) => row.id)])).toEqual([
      ["Belts", ["top"]],
      ["Lift", ["lift", "arm"]],
      ["Stop", ["stop1"]],
      ["Carried", ["pallet"]],
    ]);
    expect(sections[1].rows[0].steps.map((step) => step.id)).toEqual(["lift-up", "lift-down"]);
  });

  it("puts what rests in this cycle under one heading at the end, but not a pulley whose belt runs or what is carried", () => {
    const belts = [...motion.belts, { ...motion.belts[0], id: "return", name: "Return belt" }];
    const groups = [...motion.groups, pulley("drum", "Drum", "top"), pulley("tail", "Tail", "return")];
    const sections = restingLast(sectionsOf({ ...motion, belts, groups }, times, new Map([["stop1", [20, 30, 850] as const]])));
    expect(sections.at(-1)!.name).toBe("Not in this cycle");
    expect(sections.at(-1)!.rows.map(({ id }) => id).toSorted()).toEqual(["arm", "return", "tail"]);
    expect(sections.slice(0, -1).flatMap(({ rows }) => rows.map(({ id }) => id)).toSorted()).toEqual(["drum", "lift", "pallet", "stop1", "top"]);
    // With nothing at rest, the headings stay as they are.
    const moving = sections.slice(0, -1);
    expect(restingLast(moving)).toEqual(moving);
  });

  it("puts the pulleys that only turn with their belt under one heading before what is carried, each its own row, by their belts", () => {
    const belts = [...motion.belts, { ...motion.belts[0], id: "return", name: "Return belt" }];
    const withPulleys = { ...motion, belts, groups: [pulley("r-end", "Return end pulley", "return"), pulley("t-end", "Top end pulley", "top"), ...motion.groups, pulley("t-drive", "Top drive pulley", "top")] };
    const sections = sectionsOf(withPulleys, times);
    expect(sections.map((section) => [section.name, section.rows.map((row) => row.id)])).toEqual([
      ["Belts", ["top", "return"]],
      ["Not at a station", ["stop1", "lift", "arm"]],
      ["Coupled pulleys", ["t-drive", "t-end", "r-end"]],
      ["Carried", ["pallet"]],
    ]);
    expect(sections[2].rows.map((row) => row.follows)).toEqual(["top", "top", "return"]);
    // A pulley with a step of its own stays with the groups that move.
    const stepped = { ...withPulleys, steps: [...motion.steps, { id: "spin", do: "move" as const, group: "t-end", to: 90, profile: "smooth" as const, start: { after: "run" }, time: 1, by: "you" as const }] };
    expect(sectionsOf(stepped, timing(stepped.steps).times).at(-2)!.rows.map((row) => row.id)).toEqual(["t-drive", "r-end"]);
  });

  it("takes no pulley that only turns with its belt for a joint of an arm", () => {
    const [stopper, lift, arm] = motion.groups;
    // A turn on a slide, with a pulley on the turn: three deep, but only two of them move.
    const mounted = { ...motion, groups: [stopper, lift, { ...arm, on: "lift" }, { ...pulley("drum", "Drum", "top"), on: "arm" }] } as MotionFile;
    expect(armsOf(mounted)).toEqual([]);
    expect(sectionsOf(mounted, times).at(-1)).toMatchObject({ name: "Coupled pulleys", rows: [{ id: "drum", follows: "top" }] });
  });

  it("gives a heading whose name is taken a number", () => {
    const middles = new Map([
      ["stop1", [0, 0, 900] as const],
      ["lift", [1000, 0, 900] as const],
      ["arm", [2000, 0, 900] as const],
    ]);
    const stations = [0, 1000, 2000].map((x, at) => ({ name: at === 1 ? "Lift 2" : "Lift", at: [x, 0, 900] as [number, number, number] }));
    expect(sectionsOf({ ...motion, stations }, times, middles).map((section) => section.name)).toEqual(["Belts", "Lift", "Lift 2", "Lift 3", "Carried"]);
  });

  it("keeps the groups the 3D view hasn't placed under one heading until it has", () => {
    expect(sectionsOf(motion, times).map((section) => [section.name, section.rows.map((row) => row.id)])).toEqual([
      ["Belts", ["top"]],
      ["Not at a station", ["stop1", "lift", "arm"]],
      ["Carried", ["pallet"]],
    ]);
  });
});

describe("the steps of a row to draw", () => {
  // The lift goes up from 2 s to 3 s, waits, and goes down from 3.5 s to 4.5 s.
  const row = motion.steps.filter((step) => step.do === "move" && step.group === "lift");
  const near = (from: number, to: number) => stepsNear(row, times, from, to).map(({ step, at }) => `${at} ${step.id}`);

  it("are those in sight, and the one before a wait that goes on in sight", () => {
    expect(near(0, 10)).toEqual(["0 lift-up", "1 lift-down"]);
    expect(near(0, 1)).toEqual([]);
    expect(near(2.5, 2.8)).toEqual(["0 lift-up"]);
    expect(near(3.2, 3.4)).toEqual(["0 lift-up"]);
    expect(near(4, 10)).toEqual(["1 lift-down"]);
  });

  it("leave out a step that is gone, which a row on its way out still holds", () => {
    expect(stepsNear([{ ...row[0], id: "gone" }, row[1]], times, 0, 10).map(({ step }) => step.id)).toEqual(["lift-down"]);
  });
});

describe("going through the steps", () => {
  const order = stepOrder(motion.steps, times);

  it("numbers the steps as they start, and a step that starts with another after it in the file", () => {
    expect(order.map((step) => step.id)).toEqual(["run", "stop-up", "lift-up", "lift-down"]);
  });

  it("says which steps run and which are done, a step ending just as the playhead gets there done", () => {
    const at = phaseAt(2, times);
    expect([...at.done].sort()).toEqual(["run", "stop-up"]);
    expect([...at.running]).toEqual(["lift-up"]);
  });

  it("finds the next and the step before, and the next end to pause at", () => {
    expect(stepBeside(order, times, 0, 1)?.id).toBe("lift-up");
    expect(stepBeside(order, times, 2, 1)?.id).toBe("lift-down");
    expect(stepBeside(order, times, 2, -1)?.id).toBe("stop-up");
    expect(stepBeside(order, times, 4.5, 1)).toBeUndefined();
    expect(nextEnd(times, 0)).toBe(0.5);
    expect(nextEnd(times, 0.5)).toBe(2);
    expect(nextEnd(times, 4.5)).toBeUndefined();
  });

  it("spaces the ruler's marks at least 56 px apart", () => {
    expect(tickEvery(100)).toBe(1);
    expect(tickEvery(400)).toBe(0.2);
    expect(tickEvery(20)).toBe(5);
  });

  it("keeps the ruler to a few marks however long the cycle or its target", () => {
    for (const span of [3_600, 86_400, 1e13]) {
      const every = tickEvery(1000 / span);
      expect(every * (1000 / span)).toBeGreaterThanOrEqual(56);
      expect(span / every).toBeLessThan(20);
    }
    expect(tickEvery(56 / 1000)).toBe(1000);
  });

  it("puts small marks between the ruler's labels, finer as you zoom in", () => {
    expect(rulerMarks(74)).toEqual({ major: 1, minor: 1 / 3 });
    expect(rulerMarks(300)).toEqual({ major: 0.2, minor: 0.1 });
    expect(rulerMarks(560)).toEqual({ major: 0.1, minor: 0.05 });
    expect(rulerMarks(20)).toEqual({ major: 5, minor: 1 });
    expect(rulerMarks(56 / 1000)).toEqual({ major: 1000, minor: 500 });
  });

  it("zooms in until a label stands at each tenth of a second, and never out past the fit", () => {
    expect(zoomMost(70)).toBe(8);
    expect(zoomMost(2000)).toBe(1);
    expect(zoomMost(0)).toBe(1);
  });

  it("keeps the time under the pointer in place through a zoom", () => {
    // 2 s stands 208 px into the ruler, under a pointer 108 px from the view's left.
    const scroll = scrollAfterZoom(100, 108, 100, 200, 8);
    expect(scroll).toBe(300);
    expect((scroll + 108 - 8) / 200).toBe(2);
  });
});

describe("dragging a step", () => {
  // run 0 to 2, stop-up 0 to 0.5, lift-up 2 to 3, lift-down 3.5 to 4.5.
  it("snaps to the end of a step, to its start, or to 0, within reach", () => {
    expect(startAt(motion.steps, times, "lift-down", 3.04, 0.1)).toEqual({ after: "lift-up" });
    expect(startAt(motion.steps, times, "lift-down", 0.46, 0.1)).toEqual({ after: "stop-up" });
    expect(startAt(motion.steps, times, "stop-up", 2.05, 0.1)).toEqual({ after: "run" });
    expect(startAt(motion.steps, times, "lift-down", 0.04, 0.1)).toEqual({ first: true });
  });

  it("waits after the latest end or start before it anywhere else, and never after a step that waits for it", () => {
    expect(startAt(motion.steps, times, "lift-down", 3.62, 0.1)).toEqual({ after: "lift-up", wait: 0.6 });
    expect(startAt(motion.steps, times, "lift-down", 1.2, 0.1)).toEqual({ after: "stop-up", wait: 0.7 });
    // Every other step waits for run, one way or another: it can only start first, and wait.
    expect(startAt(motion.steps, times, "run", 3.06, 0.1)).toEqual({ first: true, wait: 3.05 });
    expect(startAt(motion.steps, times, "lift-up", 4.6, 0.1)).toEqual({ after: "run", wait: 2.6 });
  });

  it("nudges a wait by a twentieth of a second, never below none", () => {
    expect(nudged({ after: "a", wait: 0.2 }, 0.05)).toEqual({ after: "a", wait: 0.25 });
    expect(nudged({ after: "a", wait: 0.05 }, -0.05)).toEqual({ after: "a" });
    expect(nudged({ with: "a" }, -0.05)).toEqual({ with: "a" });
    expect(nudged({ first: true }, 0.05)).toEqual({ first: true, wait: 0.05 });
    expect(nudged({ first: true, wait: 0.05 }, -0.05)).toEqual({ first: true });
  });
});

describe("adding a step", () => {
  it("starts it after the step that ends last before then, or first with a wait", () => {
    expect(startAtTime(motion.steps, times, 3.2)).toEqual({ after: "lift-up", wait: 0.2 });
    expect(startAtTime(motion.steps, times, 0.5)).toEqual({ after: "stop-up" });
    expect(startAtTime(motion.steps, times, 0.3)).toEqual({ first: true, wait: 0.3 });
  });

  it("sends a slide to the other end of its travel from where it stands then, and runs a belt", () => {
    // The lift is drawn down; it is up from 3 s, after lift-up, and down again after lift-down.
    const up = newStep(motion, times, { id: "lift", kind: "slide" }, 1);
    expect(up).toEqual({ id: "lift-1", do: "move", group: "lift", to: 100, profile: "smooth", start: { after: "stop-up", wait: 0.5 }, time: 0.5, by: "you" });
    expect(newStep(motion, times, { id: "lift", kind: "slide" }, 3.2)).toMatchObject({ to: 0 });
    expect(newStep(motion, times, { id: "top", kind: "belt" }, 0)).toEqual({ id: "top-1", do: "run", belt: "top", start: { first: true }, time: 0.5, by: "you" });
    // A carried thing passes on from who holds it then: to the first group that doesn't, or back onto its belt from away.
    expect(newStep(motion, times, { id: "pallet", kind: "carried" }, 0, "top")).toEqual({ id: "pallet-1", do: "pass", thing: "pallet", to: "stop1", start: { first: true }, time: 0.5, by: "you" });
    expect(newStep(motion, times, { id: "pallet", kind: "carried" }, 0, "away")).toMatchObject({ do: "pass", to: "top" });
  });
});

describe("taking a step away", () => {
  it("leaves the steps that waited for it where they were, never waiting for each other", () => {
    const steps: MotionFile["steps"] = [
      { id: "p", do: "run", belt: "top", start: { first: true }, time: 1, by: "you" },
      { id: "r", do: "move", group: "stop1", to: 20, profile: "air", start: { after: "p", wait: 0.5 }, time: 0.5, by: "you" },
      { id: "x", do: "move", group: "lift", to: 100, profile: "smooth", start: { with: "r" }, time: 1, by: "you" },
      { id: "y", do: "move", group: "arm", to: 90, profile: "smooth", start: { with: "r" }, time: 1, by: "you" },
    ];
    const before = timing(steps).times;
    const after = applyChanges({ ...motion, steps }, removal(steps, before, "r"));
    expect(motionProblems(after)).toEqual([]);
    const { times: now } = timing(after.steps);
    expect(after.steps.map((step) => step.id)).toEqual(["p", "x", "y"]);
    for (const id of ["x", "y"]) expect(now.get(id)!.start).toBeCloseTo(before.get(id)!.start);
  });

  it("keeps their exact time, so a move right behind one of them on the same slide still fits", () => {
    const move = (id: string, group: string, to: number, start: object, time: number) => ({ id, do: "move", group, to, profile: "smooth", start, time, by: "you" });
    for (const time of [0.33, 1 / 3]) {
      const steps = [
        move("swing", "arm", 90, { first: true }, 1),
        move("stop-up", "stop1", 20, { after: "swing" }, time),
        move("lift-up", "lift", 100, { after: "stop-up" }, 1),
        move("lift-down", "lift", 0, { first: true, wait: 2 + time }, 1),
      ] as MotionFile["steps"];
      const before = timing(steps).times;
      const after = applyChanges({ ...motion, steps }, removal(steps, before, "stop-up"));
      expect(timing(after.steps).times.get("lift-up")!.start).toBeCloseTo(before.get("lift-up")!.start, 8);
      expect(motionProblems(after)).toEqual([]);
    }
  });
});

describe("phaseBoundaries and phaseWindow", () => {
  it("keeps phaseAt constant within every window, including zero-duration steps and exact boundaries", () => {
    const times = new Map([
      ["a", { start: 0, end: 1.5 }],
      ["b", { start: 1.5, end: 1.5 }],
      ["c", { start: 1.5, end: 3.0 }],
      ["d", { start: 0.75, end: 2.25 }],
    ]);
    const bounds = phaseBoundaries(times);
    const same = (x: number, y: number) => {
      const px = phaseAt(x, times);
      const py = phaseAt(y, times);
      expect([...px.running].sort()).toEqual([...py.running].sort());
      expect([...px.done].sort()).toEqual([...py.done].sort());
    };
    const samples = [
      -1,
      0,
      0.5,
      0.75 - 2e-6,
      0.75 - 1e-6,
      0.75,
      1.0,
      1.5 - 2e-6,
      1.5 - 1e-6,
      1.5,
      1.5 + 1e-6,
      2.25 - 1e-6,
      2.25,
      3.0 - 1e-6,
      3.0,
      4.0,
    ];
    for (const s of samples) {
      const win = phaseWindow(bounds, s);
      expect(s).toBeGreaterThanOrEqual(win.low);
      expect(s).toBeLessThan(win.high);
      if (Number.isFinite(win.low)) same(s, win.low);
      if (Number.isFinite(win.low) && Number.isFinite(win.high)) same(s, (win.low + win.high) / 2);
    }
  });
});
