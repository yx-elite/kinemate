import type { RunEvent } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { actsOf } from "./kinora-act";

const step = { id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.6, by: "kinora", profile: "air" } as const;

describe("actsOf", () => {
  it("acts out each change, reads the motion again once one is in, and shows what play and select_steps asked once they ended well", () => {
    const before: RunEvent[] = [{ type: "tool", id: "t1", words: "Playing", paths: [], show: { from: 1, to: 2 } }];
    const added: RunEvent[] = [
      { type: "tool-end", id: "t1", failed: false },
      { type: "change", id: "1.c1", why: "Faster.", steps: [{ id: "s1", before: step, after: { ...step, time: 0.4 } }], ask: true },
      { type: "change-end", id: "1.c1", result: "applied" },
      { type: "tool", id: "t2", words: "Choosing", paths: [], show: { steps: ["s1"] } },
      { type: "tool-end", id: "t2", failed: true },
      { type: "change-end", id: "1.c2", result: "rejected" },
      { type: "change", id: "1.c3", why: "It pushes.", steps: [], groups: [{ id: "stop1", before: {}, after: { carries: { from: 10, way: "pushes" } } }], ask: false },
      { type: "change-end", id: "1.c3", result: "applied" },
    ];
    expect(actsOf(before, added, "r")).toEqual([
      { kind: "show", key: "r:1", show: { from: 1, to: 2 } },
      { kind: "gesture", key: "r:2", steps: added[1].type === "change" ? added[1].steps : [] },
      { kind: "motion", key: "r:3" },
      // A change to a group alone moves no bar: nothing to act out, but the motion is read again.
      { kind: "motion", key: "r:8" },
    ]);
  });
});
