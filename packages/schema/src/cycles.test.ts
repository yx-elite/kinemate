import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { inEnglish } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import { Proposal } from "./ai-run.ts";
import { FIRST_CYCLE } from "./cycle-id.ts";
import { askedOf, changeCycles, changedCycles, type Cycle, cycleAsked, type CyclesFile, cycleOf, cyclesBetween, cyclesOf, draftIn, leftToCheck, mainCycle, mergeInCycle, putCycle, SavedMotion, savesBetween } from "./cycles.ts";
import type { UpdateQuestion } from "./keep-work.ts";
import { applyChanges, mergeProposal, type MotionFile, motionStamp } from "./motion.ts";
import { type DrawnBox, placesOf } from "./places.ts";
import { problemsOf } from "./said.ts";
import { asCurrentFile, CurrentFile } from "./version.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const one: MotionFile = { ...mergeProposal(null, "p001", proposal), target: 12 };
const lost: UpdateQuestion = { id: "which:Conveyor/Arm:1", things: ["arm"], asks: "which", old: ["Conveyor/Arm:1"], new: [], suggested: [null] };
const reach: UpdateQuestion = { id: "reach:s2:stop1", things: ["stop1"], asks: "reach", does: "takes", thing: "part", passes: [], steps: ["s2"], travel: 20, to: 0, off: [5, 0, 0], suggested: 5 };
const { format: _, fromProposal, steps, target: _target, ...shared } = one;
const three: CyclesFile = {
  ...shared,
  format: 2,
  cycles: [
    { id: "c1", name: "Normal", fromProposal, steps, target: 12 },
    { id: "c2", name: "Reject", steps: [], target: 9 },
    { id: "c3", steps: steps.slice(0, 1) },
  ],
};
const problems = (file: unknown) => problemsOf(SavedMotion.safeParse(file).error!).map(inEnglish);

describe("the cycles of a motion.json", () => {
  it("has one cycle in a file of format 1, which stays as it is", () => {
    expect(cyclesOf(one)).toEqual([{ id: FIRST_CYCLE, fromProposal, steps, target: 12 }]);
    expect(cyclesOf(null)).toEqual([]);
    expect(mainCycle(one)).toBe(one);
    expect(cycleOf(one, FIRST_CYCLE)).toBe(one);
    expect(cycleOf(one, "c2")).toBeUndefined();
    expect(putCycle(one, undefined, { ...one, target: 5 })).toEqual({ ...one, target: 5 });
    expect(() => putCycle(one, "c2", one)).toThrow();
  });

  it("gives each cycle as a motion of its own, and puts it back without touching the others", () => {
    expect(mainCycle(three)).toEqual(one);
    expect(cycleOf(three, "c3")).toEqual({ ...shared, format: 1, steps: steps.slice(0, 1) });
    for (const { id } of three.cycles) {
      expect(putCycle(three, id, cycleOf(three, id)!)).toEqual(three);
      const changed = putCycle(three, id, { ...cycleOf(three, id)!, target: 3 }) as CyclesFile;
      expect(changed.cycles.map(({ target }) => target)).toEqual(three.cycles.map((cycle) => (cycle.id === id ? 3 : cycle.target)));
      expect(changed.cycles.filter((cycle) => cycle.id !== id)).toEqual(three.cycles.filter((cycle) => cycle.id !== id));
    }
    expect(() => putCycle(three, "c4", one)).toThrow();
  });

  it("keeps a question about steps with its cycle, and every other for all of them", () => {
    const asked = putCycle(three, "c2", { ...cycleOf(three, "c2")!, toCheck: [lost, reach] }) as CyclesFile;
    expect(asked.toCheck).toEqual([lost]);
    expect(asked.cycles.map(({ toCheck }) => toCheck)).toEqual([undefined, [reach], undefined]);
    expect(cycleOf(asked, "c1")!.toCheck).toEqual([lost]);
    expect(cycleOf(asked, "c2")!.toCheck).toEqual([lost, reach]);
    expect(leftToCheck(asked)).toEqual([lost, reach]);
  });

  it("stamps each cycle by itself, so a change of one is no change of another", () => {
    const changed = putCycle(three, "c1", applyChanges(one, [{ change: "target", target: 3 }]));
    expect(motionStamp(cycleOf(changed, "c1")!)).not.toBe(motionStamp(cycleOf(three, "c1")!));
    expect(motionStamp(cycleOf(changed, "c2")!)).toBe(motionStamp(cycleOf(three, "c2")!));
  });

  it("refuses a file whose cycles don't fit what moves, and says which cycle", () => {
    expect(SavedMotion.parse(three)).toEqual(three);
    const without = putCycle(three, "c2", { ...cycleOf(three, "c2")!, groups: one.groups.filter(({ id }) => id !== "arm") });
    expect(problems(without).some((said) => said.includes("Normal"))).toBe(true);
    expect(problems(without).some((said) => said.includes("Reject"))).toBe(false);
    expect(problems({ ...three, cycles: [three.cycles[0], three.cycles[0]] })).toHaveLength(1);
    expect(SavedMotion.safeParse({ ...three, cycles: [] }).success).toBe(false);
  });
});

describe("the list of cycles", () => {
  const added: Cycle = { id: "c-9f", name: "Cleaning", steps: steps.slice(0, 2) };
  const made = (saved: SavedMotion | null, ...changes: Parameters<typeof changeCycles>[1]) => SavedMotion.parse(changeCycles(saved, changes));

  it("makes a file of format 2 with the second cycle, and one of format 1 again once only the first is left", () => {
    const two = made({ ...one, toCheck: [lost, reach] }, { change: "add", cycle: added, at: 1 }, { change: "name", id: "c1", name: "Normal" });
    expect(two).toMatchObject({ format: 2, toCheck: [lost], cycles: [{ id: "c1", name: "Normal", steps, target: 12, toCheck: [reach] }, added] });
    expect(made(two, { change: "remove", id: added.id })).toEqual({ ...one, toCheck: [lost, reach] });
    // Without its first one the file stays of format 2: an id is never used again.
    expect(made(two, { change: "remove", id: "c1" })).toMatchObject({ format: 2, cycles: [added] });
  });

  it("starts from nothing too, and never gets empty, a second cycle of one id, or a change of one that isn't there", () => {
    expect(made(null, { change: "add", cycle: { id: "c2", steps: [] }, at: 1 })).toMatchObject({ format: 2, cycles: [{ id: "c1", steps: [] }, { id: "c2", steps: [] }] });
    expect(SavedMotion.safeParse(changeCycles(one, [{ change: "remove", id: "c1" }])).success).toBe(false);
    expect(SavedMotion.safeParse(changeCycles(three, [{ change: "add", cycle: three.cycles[1]!, at: 0 }])).success).toBe(false);
    expect(changeCycles(three, [{ change: "name", id: "c9", name: "No" }])).toBeUndefined();
  });

  it("gets from any list to any other and back, as undo and redo do, with each cycle that stays the same to the byte", () => {
    const [a, b, c] = three.cycles as [Cycle, Cycle, Cycle];
    const { name: _name, ...bare } = a;
    const lists = [[a, b, c], [c, b, a], [b, added, a], [added, c], [bare, c, added, b], [c, a], [b]];
    for (const from of lists)
      for (const to of lists) {
        const there = changeCycles({ ...three, cycles: from }, cyclesBetween(from, to))!;
        expect(JSON.stringify(cyclesOf(there))).toBe(JSON.stringify(to));
      }
    expect(cyclesBetween(three.cycles, three.cycles)).toEqual([]);
  });
});

describe("a proposal for one of several cycles", () => {
  it("keeps what the steps of the others move and need, also what holds it and rides on it, and nothing else", () => {
    // It found the belt and the stopper again, and neither the arm nor the pallets nor the station.
    const fewer: Proposal = { ...proposal, groups: proposal.groups.filter(({ id }) => id === "stop1"), stations: [], cycle: proposal.cycle.slice(0, 2) };
    // The third cycle only runs the belt, so the arm may go.
    expect(mergeInCycle(three, "c1", "p002", fewer).groups.map(({ id }) => id)).toEqual(["stop1", "pallets", "part"]);
    const merged = mergeInCycle(three, "c2", "p002", fewer);
    expect(merged.groups.map(({ id }) => id)).toEqual(["stop1", "arm", "pallets", "part"]);
    expect(merged.target).toBe(9);
    const saved = SavedMotion.parse(putCycle(three, "c2", merged)) as CyclesFile;
    expect([saved.cycles[0], saved.cycles[2]]).toEqual([three.cycles[0], three.cycles[2]]);
  });

  describe("leaves every other cycle as it played before", () => {
    const sure = { evidence: "Seen", sure: "high" } as const;
    const slide = (id: string, more: object = {}) => ({ id, name: id, kind: "slide", parts: [`M/${id}:1`], axis: [1, 0, 0], travel: 100, modelledAt: 0, ...sure, ...more });
    const turn = (id: string, more: object = {}) => ({ id, name: id, kind: "turn", parts: [`M/${id}:1`], axis: [0, 0, 1], origin: [0, 0, 0], travel: 360, modelledAt: 0, ...sure, ...more });
    const carried = (id: string, more: object = {}) => ({ id, name: id, kind: "carried", parts: [`M/${id}:1`], ...sure, ...more });
    const move = (group: string, to: number) => ({ id: "s1", do: "move", group, to, start: { first: true }, time: 1, why: "Moves" });
    const run = (more: object = {}) => ({ id: "s1", do: "run", belt: "belt", start: { first: true }, time: 2, why: "Runs", ...more });
    const belt = { id: "belt", name: "belt", parts: ["M/belt:1"], direction: [1, 0, 0], surface: 0, speed: 300, ...sure };
    const stations = [{ name: "Near", at: [200, 0, 0] }, { name: "Far", at: [500, 0, 0] }];
    const spare = slide("spare");
    /** A cylinder on its swivel pin, which pushes a lever: a pinned loop. */
    const loop = [turn("body", { origin: [0, 0, 0], travel: 90 }), slide("rod", { on: "body", pinnedTo: { group: "lever", at: [200, 0, 0] } }), turn("lever", { origin: [200, 100, 0], travel: 90 })];
    const machines: [string, { belts?: object[]; groups: object[]; stations?: object[] }, object[]][] = [
      ["a belt with a pallet, a part on it, and a pulley that follows it", { belts: [belt], groups: [carried("pallet", { on: "belt" }), carried("part", { on: "pallet" }), turn("pulley", { spins: true, drivenBy: { belt: "belt", diameter: 60 } })], stations }, [run({ to: "Far" })]],
      ["a belt that runs to the next station ahead", { belts: [belt], groups: [carried("pallet", { on: "belt" })], stations }, [run()]],
      ["an arm with a slide on it, a belt on that and a pallet on the belt", { belts: [{ ...belt, on: "jaw" }], groups: [turn("arm"), slide("jaw", { on: "arm" }), carried("pallet", { on: "belt" })] }, [move("arm", 90)]],
      ["a lift that takes what it meets", { groups: [slide("lift", { axis: [0, 1, 0], carries: { from: 10 } }), carried("box")] }, [move("lift", 50)]],
      ["a lift whose column moves too", { groups: [slide("column"), slide("lift", { on: "column" })] }, [move("lift", 50)]],
      ["a rod pinned to a lever", { groups: loop }, [move("rod", 30)]],
      ["a lever that moves the rod pinned to it", { groups: loop }, [move("lever", 20)]],
      ["a clamp on a lever that a pinned rod moves", { groups: [...loop, turn("clamp", { on: "lever" })] }, [move("rod", 30)]],
      ["a copy the drawing doesn't show", { belts: [belt], groups: [carried("pallet", { copies: [{ id: "second", at: "Near", on: "belt" }] })], stations }, [run({ to: "Far" })]],
      ["a slide that starts away from the drawing, in a cycle with no steps", { groups: [slide("gate", { startsAt: 40 }), carried("box", { on: "gate" })] }, []],
    ];
    it.each(machines)("%s", (_, { belts = [], groups, stations = [] }, cycle) => {
      const found = Proposal.parse({ ...proposal, belts, groups: [spare, ...groups], stations, cycle: cycle.length > 0 ? cycle : [move("spare", 5)] });
      const main = { ...mergeProposal(null, "p001", found), ...(cycle.length === 0 && { steps: [] }) };
      const before = SavedMotion.parse(changeCycles(main, [{ change: "add", cycle: { id: "c2", steps: [] }, at: 1 }]));
      // Kinora's cycle for the second one moves the spare slide alone, and names nothing else.
      const only = Proposal.parse({ ...found, belts: [], groups: [spare], stations: [], cycle: [move("spare", 50)] });
      const after = SavedMotion.parse(putCycle(before, "c2", mergeInCycle(before, "c2", "p002", only)));
      const size: DrawnBox = [[-10, 0, -10], [10, 20, 10]];
      const ids = [...found.belts, ...found.groups, { id: "second" }].map(({ id }) => id);
      const played = (saved: SavedMotion) => {
        const motion = cycleOf(saved, "c1")!;
        const places = placesOf(motion, new Map(motion.groups.map(({ id }) => [id, size])));
        return [0, 0.3, 0.7, 1].map((share) => {
          const at = places.at(places.cycle * share);
          return ids.map((id) => at.get(id));
        });
      };
      // Something does move in it, or stands elsewhere than drawn.
      expect(played(before).flat().some((place) => place && !isDeepStrictEqual([...place.move], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]))).toBe(true);
      expect(played(after)).toEqual(played(before));
      expect(cycleOf(after, "c2")!.steps).toHaveLength(1);
    });
  });

  it("leaves out one whose parts move with something else now, and the file then says which cycle needs it", () => {
    const other: Proposal = { ...proposal, groups: proposal.groups.map((group) => (group.id === "arm" ? { ...group, id: "swing" } : group)), cycle: proposal.cycle.slice(0, 2) };
    const file = putCycle(three, "c2", mergeInCycle(three, "c2", "p002", other));
    expect(problems(file).join()).toContain("Normal");
  });
});

it("has a draft of Kinora's only in the cycle whose newest proposal you did not accept", () => {
  const newest = { id: "p002", proposal };
  expect(draftIn(three, "c1", { id: "p001", proposal })).toBeNull();
  expect(draftIn(three, "c2", newest)).toEqual(mergeInCycle(three, "c2", "p002", proposal));
  expect(draftIn(three, "c2", { ...newest, past: true })).toBeNull();
  expect(draftIn(three, "c3", undefined)).toBeNull();
  expect(draftIn(null, undefined, newest)).toEqual(mergeProposal(null, "p002", proposal));
});

describe("what undo and redo send", () => {
  /** `from` after the saves that should make it `to`. */
  const after = (from: SavedMotion, { list, cycles }: ReturnType<typeof savesBetween>) =>
    cycles.reduce((now, { id, on, changes }) => {
      expect(cycleOf(now, id)).toEqual(on);
      return putCycle(now, id, applyChanges(on, changes));
    }, list.length > 0 ? changeCycles(from, list)! : from);
  const slower = putCycle(three, "c2", { ...cycleOf(three, "c2")!, target: 20 });
  const renamed: SavedMotion = { ...three, groups: three.groups.map((group) => (group.id === "arm" ? { ...group, name: "Long arm" } : group)) };
  const fewer = changeCycles(slower, [{ change: "remove", id: "c3" }, { change: "name", id: "c1", name: "Good" }])!;

  it("is a change of the one cycle that is another now", () => {
    expect(changedCycles(three, slower).map(({ id }) => id)).toEqual(["c2"]);
    const saves = savesBetween(three, slower);
    expect([saves.list, saves.cycles.map(({ id }) => id)]).toEqual([[], ["c2"]]);
    expect(after(three, saves)).toEqual(slower);
    expect(savesBetween(three, three)).toEqual({ list: [], cycles: [] });
  });

  it("sends a change of what moves once, though it is every cycle's", () => {
    expect(changedCycles(three, renamed)).toHaveLength(3);
    const saves = savesBetween(three, renamed);
    expect(saves.cycles).toHaveLength(1);
    expect(after(three, saves)).toEqual(renamed);
  });

  it("changes the list first, then the cycles, both ways", () => {
    for (const [from, to] of [[three, fewer], [fewer, three], [three, one], [one, three]] as const) expect(after(from, savesBetween(from, to))).toEqual(to);
  });
});

it("says which cycle a question about steps is for", () => {
  expect(cycleAsked(reach)).toBe("c1");
  expect(cycleAsked({ ...reach, id: askedOf("c-9f", reach.id) })).toBe("c-9f");
  expect(askedOf("c1", reach.id)).toBe(reach.id);
  expect(cycleAsked(lost)).toBeUndefined();
});

describe("current.json", () => {
  const current = (motion: SavedMotion | null) => asCurrentFile({ revision: "rev01", mark: "m", machine: { motion, look: { format: 1 }, placement: { format: 1, up: "z" } } } as never);
  it("is of format 2 only while the motion is, so an older Kinemate reads every other", () => {
    expect(current(null).format).toBe(1);
    expect(current(one).format).toBe(1);
    expect(current(three).format).toBe(2);
    const { machine: __, ...settled } = current(three);
    expect(asCurrentFile(settled).format).toBe(1);
    expect(CurrentFile.safeParse({ ...current(three), format: 1 }).success).toBe(false);
  });
});
