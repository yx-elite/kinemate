import { applyChanges, type DrawnBox, EMPTY_MOTION, type Group, MotionFile, type MotionStep } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { adding, asKind, axisName, cantJoin, draftFrom, draftOf, editing, idFor, kindStays, madeOf, type MoveDraft, moverIn, namesIn, previewEdit, previewOf, snapped, toggled } from "./make-move";

/** A lift 200 × 100 × 50 mm whose bottom stands 300 mm up. */
const box: DrawnBox = [
  [0, 0, 300],
  [200, 100, 350],
];
const motion: MotionFile = {
  ...EMPTY_MOTION,
  belts: [{ id: "infeed", name: "Infeed belt", parts: ["Line/Infeed"], evidence: "Two pulleys", sure: "high", direction: [1, 0, 0], surface: 700 }],
  groups: [{ id: "stopper", name: "Stopper", parts: ["Line/Stop unit/Rod"], evidence: "A cylinder", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 20, modelledAt: 0 }],
};
const nameOf = (path: string) => path.split("/").at(-1)!;

describe("making a move by hand", () => {
  it("starts as a slide of the part going up, 100 mm", () => {
    expect(draftOf(["Line/Lift"], "Lift", "z")).toEqual({ name: "Lift", parts: ["Line/Lift"], kind: "slide", axis: [0, 0, 1], pivot: null, travel: 100, drawnAt: 0, speed: 0 });
    expect(draftOf(["Line/Lift"], "Lift", "y").axis).toEqual([0, 1, 0]);
  });

  it("starts a slide and a turn again from their own travel, as mm and degrees don't mix, and keeps the way", () => {
    const slide = { ...draftOf(["Line/Lift"], "Lift", "z"), travel: 250, drawnAt: 250, axis: [1, 0, 0] as [number, number, number] };
    expect(asKind(slide, "turn", box, "z")).toMatchObject({ kind: "turn", travel: 90, drawnAt: 0, axis: [1, 0, 0] });
    expect(asKind(slide, "belt", box, "z")).toMatchObject({ kind: "belt", travel: 250, axis: [1, 0, 0] });
    expect(asKind(slide, "slide", box, "z")).toBe(slide);
  });

  it("runs a belt that would go up along the longer side of its parts across the floor", () => {
    expect(asKind(draftOf(["Line/Infeed"], "Infeed", "z"), "belt", box, "z").axis).toEqual([1, 0, 0]);
    const tall: DrawnBox = [
      [0, 0, 0],
      [100, 300, 200],
    ];
    expect(asKind(draftOf(["Line/Infeed"], "Infeed", "y"), "belt", tall, "y").axis).toEqual([0, 0, 1]);
  });

  it("takes the noise out of a picked face's way, and names the axis it lies along", () => {
    expect(snapped([0.00003, -0.99999999, 0])).toEqual([0, -1, 0]);
    expect(snapped([3, 0, 4])).toEqual([0.6, 0, 0.8]);
    expect(snapped([1, 0.00002, 1])).toEqual([0.707107, 0, 0.707107]);
    expect(axisName([0, -1, 0])).toBe("−Y");
    expect(axisName([0, 0, 1])).toBe("+Z");
    expect(axisName([0.6, 0, 0.8])).toBeNull();
  });

  it("gives a short name from the name people read, free among the names there", () => {
    expect(idFor("Lift (Front)", new Set())).toBe("lift-front");
    expect(idFor("Hébergé à l'arrière", new Set())).toBe("heberge-a-l-arriere");
    expect(idFor("Stopper", namesIn(motion))).toBe("stopper-2");
    expect(idFor("Ground", new Set())).toBe("ground-2");
    expect(idFor("???", new Set())).toBe("move");
    expect(idFor("a".repeat(60), new Set())).toHaveLength(36);
  });

  it("keeps a part out that moves already, holds a part that moves, or is in the move already", () => {
    expect(cantJoin("Line/Infeed/Roller:3", [], motion, nameOf)).toBe("Roller:3 already moves with Infeed belt.");
    expect(cantJoin("Line/Stop unit", [], motion, nameOf)).toBe("Stop unit contains parts of Stopper, which has its own motion.");
    expect(cantJoin("Line/Lift/Plate", ["Line/Lift"], motion, nameOf)).toBe("Plate is in Lift, which is already in this motion.");
    expect(cantJoin("Line/Lift", ["Line/Lift/Plate"], null, nameOf)).toBeNull();
  });

  it("adds a part, in place of the parts of it there, and takes one away", () => {
    expect(toggled(["Line/Lift/Plate", "Line/Guide"], "Line/Lift")).toEqual(["Line/Guide", "Line/Lift"]);
    expect(toggled(["Line/Lift", "Line/Guide"], "Line/Lift")).toEqual(["Line/Guide"]);
  });

  it("makes a slide, a turn through the middle of its parts or a picked pivot, and a belt whose top is its parts' top", () => {
    const draft = { ...draftOf(["Line/Lift"], " Lift ", "z"), drawnAt: 150 };
    expect(madeOf(draft, "lift", box, "z")).toEqual({ id: "lift", name: "Lift", parts: ["Line/Lift"], evidence: "Made by hand on the Motion page.", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 100, modelledAt: 100 });
    const turn = asKind(draft, "turn", box, "z");
    expect(madeOf(turn, "lift", box, "z")).toMatchObject({ kind: "turn", origin: [100, 50, 325], travel: 90, modelledAt: 0 });
    expect(madeOf({ ...turn, pivot: [10.04, 20.06, 30] }, "lift", box, "z")).toMatchObject({ origin: [10, 20.1, 30] });
    const belt = { ...asKind(draft, "belt", box, "z"), axis: [1, 0, 0] as [number, number, number] };
    expect(madeOf(belt, "lift", box, "z")).toEqual({ id: "lift", name: "Lift", parts: ["Line/Lift"], evidence: "Made by hand on the Motion page.", sure: "high", direction: [1, 0, 0], surface: 350 });
    expect(madeOf({ ...belt, speed: 250 }, "lift", box, "y")).toMatchObject({ surface: 100, speed: 250 });
  });

  it("adds what it made after the belts or groups there, as a change the motion file takes", () => {
    const slide = madeOf(draftOf(["Line/Lift"], "Lift", "z"), "lift", box, "z");
    const belt = madeOf({ ...draftOf(["Line/Out"], "Out", "z"), kind: "belt", axis: [1, 0, 0] }, "out", box, "z");
    const after = applyChanges(motion, [adding(motion, slide), adding(applyChanges(motion, [adding(motion, slide)]), belt)]);
    expect(MotionFile.parse(after)).toMatchObject({ groups: [{ id: "stopper" }, { id: "lift" }], belts: [{ id: "infeed" }, { id: "out" }] });
    expect(MotionFile.parse(applyChanges(EMPTY_MOTION, [adding(null, slide)])).groups).toHaveLength(1);
  });

  it("shows the stroke as an arrow while you make it, and a belt as a slide as long as the belt, across its middle", () => {
    const shown = previewOf(motion, draftOf(["Line/Lift"], "Lift", "z"), "lift", box, "z");
    expect(shown.motion.groups.at(-1)).toMatchObject({ id: "lift", kind: "slide", travel: 100 });
    expect(shown.motion.steps).toBe(motion.steps);
    expect(shown.arrow).toEqual({ group: "lift", from: 0, to: 100, at: 0 });
    const belt = previewOf(null, { ...draftOf(["Line/Out"], "Out", "z"), kind: "belt", axis: [1, 0, 0] }, "out", box, "z");
    expect(belt.motion.groups[0]).toMatchObject({ kind: "slide", axis: [1, 0, 0], travel: 200, modelledAt: 100 });
    expect(belt.arrow).toEqual({ group: "out", from: 0, to: 200, at: 0 });
  });
});

describe("editing a move that is there", () => {
  const step = (id: string, to: number, more: Partial<MotionStep> = {}): MotionStep => ({ id, start: { first: true }, time: 1, by: "kinora", why: "It stops the box", do: "move", group: "stopper", to, profile: "smooth", ...more }) as MotionStep;
  const approved = { by: "Engineer A", at: "2026-12-26T10:00:00.000Z" };
  const turn: Group = { id: "arm", name: "Arm", parts: ["Line/Arm"], evidence: "A shaft", sure: "medium", kind: "turn", axis: [0, 0, 1], origin: [10, 20, 30], travel: 90, modelledAt: 45, on: "stopper" };
  const item: Group = { id: "box", name: "Box", parts: ["Line/Box"], evidence: "A box", sure: "high", kind: "carried", on: "infeed" };
  const machine: MotionFile = { ...motion, groups: [...motion.groups, turn, item], steps: [step("up", 20, { approved } as Partial<MotionStep>), step("half", 8, { approved, start: { after: "up" } } as Partial<MotionStep>), step("down", 0, { start: { after: "half" } })] };
  const edit = (id: string, next: Partial<MoveDraft>, from = machine) => editing(from, id, { ...draftFrom(moverIn(from, id)!), ...next }, box, "z");
  const after = (id: string, next: Partial<MoveDraft>, from = machine) => MotionFile.parse(applyChanges(from, edit(id, next, from)));

  it("finds a belt, a slide or a turn, never a thing the machine carries", () => {
    expect(moverIn(machine, "infeed")?.name).toBe("Infeed belt");
    expect(moverIn(machine, "arm")?.name).toBe("Arm");
    expect(moverIn(machine, "box")).toBeUndefined();
    expect(moverIn(null, "arm")).toBeUndefined();
  });

  it("opens with what is there, and changes nothing until you do", () => {
    expect(draftFrom(turn as never)).toEqual({ name: "Arm", parts: ["Line/Arm"], kind: "turn", axis: [0, 0, 1], pivot: [10, 20, 30], travel: 90, drawnAt: 45, speed: 0 });
    expect(draftFrom(machine.belts[0]!)).toMatchObject({ kind: "belt", axis: [1, 0, 0], speed: 0 });
    for (const id of ["infeed", "stopper", "arm"]) expect(edit(id, {})).toEqual([]);
    expect(edit("arm", { name: "  " })).toEqual([]);
    expect(editing(machine, "gone", draftFrom(turn as never), box, "z")).toEqual([]);
  });

  it("takes the steps at the old end to a longer end, and leaves the others and their approval", () => {
    const longer = after("stopper", { travel: 50 });
    expect(longer.steps.map((found) => found.do === "move" && found.to)).toEqual([50, 8, 0]);
    expect(longer.steps.map((found) => Boolean(found.approved))).toEqual([false, true, false]);
    expect(longer.groups[0]).toMatchObject({ id: "stopper", travel: 50, modelledAt: 0, evidence: "A cylinder" });
  });

  it("lets no step go past a shorter end, nor what it carries or where it starts", () => {
    const carrying: MotionFile = { ...machine, groups: machine.groups.map((found) => (found.id === "stopper" ? ({ ...found, startsAt: 20, carries: { from: 10 } } as Group) : found)) };
    const shorter = after("stopper", { travel: 5 }, carrying);
    expect(shorter.steps.map((found) => found.do === "move" && found.to)).toEqual([5, 5, 0]);
    expect(shorter.groups[0]).toMatchObject({ travel: 5, startsAt: 5, carries: { from: 5 } });
  });

  it("keeps what a turn that spins round carries within its angle, though its steps may go past it", () => {
    const spins = { ...turn, spins: true, travel: 90, carries: { from: 80 } } as Group;
    const spinning: MotionFile = { ...machine, groups: [...motion.groups, spins, item], steps: [step("spin", 720, { group: "arm" } as Partial<MotionStep>)] };
    const smaller = after("arm", { travel: 45 }, spinning);
    expect(smaller.groups[1]).toMatchObject({ travel: 45, carries: { from: 45 } });
    expect(smaller.steps[0]).toMatchObject({ to: 720 });
  });

  it("keeps what the card doesn't show, and the rows in their order", () => {
    const turned = after("arm", { axis: [0, 1, 0], pivot: null, name: "Swing arm" });
    expect(turned.groups.map((found) => found.id)).toEqual(["stopper", "arm", "box"]);
    expect(turned.groups[1]).toMatchObject({ name: "Swing arm", axis: [0, 1, 0], origin: [100, 50, 325], on: "stopper", evidence: "A shaft", sure: "high" });
    expect(after("infeed", { speed: 250 }).belts[0]).toMatchObject({ speed: 250, surface: 700, direction: [1, 0, 0] });
    expect(after("infeed", { parts: ["Line/Infeed", "Line/Roller"] }).belts[0]).toMatchObject({ surface: 350 });
  });

  it("keeps the kind while steps or another move lean on it, and else changes it to a belt", () => {
    expect(kindStays(machine, "stopper")).toBe(true);
    expect(kindStays(machine, "infeed")).toBe(true);
    expect(kindStays(machine, "arm")).toBe(false);
    const belt = after("arm", { kind: "belt", axis: [1, 0, 0] });
    expect(belt.belts.map((found) => found.id)).toEqual(["infeed", "arm"]);
    expect(belt.groups.map((found) => found.id)).toEqual(["stopper", "box"]);
  });

  it("lets its own parts come back, but none that another one moves", () => {
    expect(cantJoin("Line/Arm", [], machine, nameOf, "arm")).toBeNull();
    expect(cantJoin("Line/Arm/Hand", [], machine, nameOf, "arm")).toBeNull();
    expect(cantJoin("Line/Infeed", ["Line/Arm"], machine, nameOf, "arm")).toBe("Infeed already moves with Infeed belt.");
  });

  it("shows the changed motion with an arrow of the whole stroke, and a belt as a slide of its own", () => {
    const shown = previewEdit(machine, "stopper", { ...draftFrom(moverIn(machine, "stopper")!), travel: 50 }, box, "z");
    expect(shown.motion.groups[0]).toMatchObject({ travel: 50 });
    expect(shown.arrow).toEqual({ group: "stopper", from: 0, to: 50, at: 0 });
    const belt = previewEdit(machine, "infeed", draftFrom(machine.belts[0]!), box, "z");
    expect(belt.motion.groups.at(-1)).toMatchObject({ id: "infeed-belt", kind: "slide", travel: 200 });
    expect(belt.arrow.group).toBe("infeed-belt");
  });
});
