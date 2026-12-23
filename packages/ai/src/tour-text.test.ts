import { mergeProposal, type Proposal } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { tourText } from "./tour-text.ts";

type Box = [[number, number, number], [number, number, number]];
const machine: Proposal = {
  belts: [{ id: "top", name: "Top belt", parts: ["/a/belt"], evidence: "flat", sure: "high", direction: [1, 0, 0], surface: 800, speed: 200 }],
  groups: [
    { id: "lift", name: "Lift", parts: ["/a/lift"], evidence: "a cylinder", sure: "high", kind: "slide", axis: [0, 0, 1], travel: 50, modelledAt: 0 },
    { id: "arm", name: "Arm", parts: ["/a/arm"], evidence: "a hinge", sure: "high", kind: "turn", axis: [0, 0, 1], origin: [0, 500, 900], travel: 90, modelledAt: 0 },
    { id: "pallet", name: "Pallet", parts: ["/a/pallet"], evidence: "a plate", sure: "high", kind: "carried", on: "top", copies: [{ id: "pallet2", at: "Infeed" }] },
  ],
  stations: [
    { name: "Infeed", at: [0, 0, 810] },
    { name: "Station 1", at: [400, 0, 810] },
  ],
  cycle: [
    { id: "in", do: "run", belt: "top", to: "Station 1", start: { first: true }, time: 2, why: "in" },
    { id: "up", do: "move", group: "lift", to: 50, start: { after: "in" }, time: 1, why: "lifts" },
    { id: "down", do: "move", group: "lift", to: 0, start: { after: "up" }, time: 1, why: "back" },
    { id: "swing", do: "move", group: "arm", to: 90, start: { after: "down" }, time: 1, why: "swings" },
  ],
};
const parts = [
  { path: "/a/belt/band", box: [[-500, -100, 790], [900, 100, 800]] as Box },
  { path: "/a/lift/rod", box: [[380, -20, 700], [420, 20, 780]] as Box },
  { path: "/a/pallet/plate", box: [[-50, -50, 800], [50, 50, 820]] as Box },
  { path: "/a/arm/link", box: [[0, 480, 900], [300, 520, 920]] as Box },
];

describe("the tour guide's facts", () => {
  const text = tourText(mergeProposal(null, "p001", machine), parts);

  it("gives each moving thing's middle, size and box as drawn", () => {
    expect(text).toContain("The cycle lasts 5 s.");
    expect(text).toContain("- Pallet (pallet), carried thing: middle [0, 0, 810], size [100, 100, 20], box [-50, -50, 800] to [50, 50, 820].");
    expect(text).toContain("- Lift (lift), slide: middle [400, 0, 740], size [40, 40, 80], box [380, -20, 700] to [420, 20, 780].");
    expect(text).toContain("- Pallet (copy 1) (pallet2), a copy of pallet that starts at Infeed: the same size.");
  });

  it("says where each product stands as each step starts, and where it gets to by its end", () => {
    expect(text).toContain("Where each carried thing stands as the cycle starts: Pallet (pallet) at Infeed [0, 0, 810]; Pallet (copy 1) (pallet2) at Infeed [0, 0, 810].");
    expect(text).toContain("- 0 s to 2 s, step in: runs Top belt (top). Pallet (pallet) at Infeed [0, 0, 810] to [400, 0, 810];");
    // The pallets stand still while the lift goes up beside them, so that step doesn't name them again.
    expect(text).toContain("- 2 s to 3 s, step up: moves Lift (lift), its middle [400, 0, 740] to [400, 0, 790].\n");
    expect(text).toContain("- End of the cycle, 5 s: Pallet (pallet) at Station 1 [400, 0, 810];");
  });

  it("says where a product leaves from, and that it is out of sight then", () => {
    const leaves: Proposal = { ...machine, cycle: [machine.cycle[0]!, { id: "out", do: "pass", thing: "pallet", to: "away", start: { after: "in" }, time: 1, why: "leaves" }] };
    expect(tourText(mergeProposal(null, "p001", leaves), parts)).toContain("- 2 s to 3 s, step out: passes Pallet (pallet) on, from [400, 0, 810]. Pallet (pallet) at Station 1 [400, 0, 810] to away, out of sight.");
  });

  it("says how far a turn has turned and round what, so a camera can follow a part of it", () => {
    expect(text).toContain("- 4 s to 5 s, step swing: moves Arm (arm), its middle [150, 500, 910] to [0, 650, 910], turned 0° to 90° from as drawn round the line along [0, 0, 1] through [0, 500, 900].");
  });
});
