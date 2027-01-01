import { type ChangedShot, FIRST_CYCLE, FIRST_TOUR, type RunEvent, type TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { actsOf, cycleOfChange } from "./kinora-act";

const step = { id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.6, by: "kinora", profile: "air" } as const;

describe("actsOf", () => {
  it("acts out each change, hands on each change once it is in, and shows what play and select_steps asked once they ended well", () => {
    const faster = [{ id: "s1", before: step, after: { ...step, time: 0.4 } }];
    const pushes = [{ id: "stop1", before: {}, after: { carries: { from: 10, way: "pushes" as const } } }];
    const before: RunEvent[] = [{ type: "tool", id: "t1", words: "Playing", paths: [], show: { from: 1, to: 2 } }];
    const added: RunEvent[] = [
      { type: "tool-end", id: "t1", failed: false },
      { type: "change", id: "1.c1", why: "Faster.", steps: faster, ask: true },
      { type: "change-end", id: "1.c1", result: "applied", steps: faster },
      { type: "tool", id: "t2", words: "Choosing", paths: [], show: { steps: ["s1"] } },
      { type: "tool-end", id: "t2", failed: true },
      { type: "change-end", id: "1.c2", result: "rejected" },
      { type: "change", id: "1.c3", why: "It pushes.", steps: [], groups: pushes, ask: false },
      { type: "change-end", id: "1.c3", result: "applied", steps: [], groups: pushes },
    ];
    expect(actsOf(before, added, "r")).toEqual([
      { kind: "show", key: "r:1", show: { from: 1, to: 2 } },
      { kind: "gesture", key: "r:2", steps: added[1].type === "change" ? added[1].steps : [] },
      { kind: "motion", key: "r:3", made: { steps: faster, groups: [] } },
      // A change to a group alone moves no bar: nothing to act out, but the motion changes.
      { kind: "motion", key: "r:8", made: { steps: [], groups: pushes } },
    ]);
  });

  it("hands on a change of the tour's shots once it is in, and again, all of them oldest first, once you took them back", () => {
    const shot: TourShot = { id: "lift", title: "Lift", from: [1, 0, 0], move: "hold", seconds: 5, at: 8 };
    const one: ChangedShot[] = [{ id: "lift", before: shot, after: { ...shot, seconds: 3 } }];
    const two: ChangedShot[] = [{ id: "lift", before: { ...shot, seconds: 3 }, after: { ...shot, seconds: 2 } }];
    const before: RunEvent[] = [
      { type: "change", id: "1.c1", why: "Shorter.", steps: [], shots: one, ask: true },
      { type: "change-end", id: "1.c1", result: "applied", steps: [], shots: one, made: [shot] },
    ];
    const next: RunEvent[] = [{ type: "change", id: "1.c2", why: "Shorter.", steps: [], shots: two, ask: false }, { type: "change-end", id: "1.c2", result: "applied", steps: [], shots: two }];
    expect(actsOf([], before, "r")).toEqual([{ kind: "tour", key: "r:1", tour: FIRST_TOUR, shots: one, made: [shot] }]);
    expect(actsOf(before, [...next, { type: "undone", ids: ["1.c1", "1.c2"] }], "r")).toEqual([
      { kind: "tour", key: "r:3", tour: FIRST_TOUR, shots: two },
      { kind: "tour", key: "r:4:showcase", tour: FIRST_TOUR, shots: [...one, ...two], made: [shot], undone: true },
    ]);
    // Each says the cycle it was made in, when that is another one than the first.
    const turn = (cycle: string): RunEvent => ({ type: "turn", message: "", find: false, cycle });
    expect(actsOf([turn("c2"), ...before], [turn("c3"), ...next, { type: "undone", ids: ["1.c1"] }], "r")).toMatchObject([
      { kind: "tour", shots: two, cycle: "c3" },
      { kind: "tour", shots: one, cycle: "c2", undone: true },
    ]);
    expect([cycleOfChange([turn("c2"), ...before, turn("c3"), ...next], "1.c1"), cycleOfChange([turn("c2"), ...before, turn("c3"), ...next]), cycleOfChange([])]).toEqual(["c2", "c3", FIRST_CYCLE]);
    // An undone change to the motion comes with the saved motion instead.
    expect(actsOf(before, [{ type: "undone", ids: ["1.c9"] }], "r")).toEqual([]);
  });
});
