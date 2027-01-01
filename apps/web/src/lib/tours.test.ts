import { FIRST_TOUR, TOUR_NAME_MAX, type Tours } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { copyName, newTourName, ofAllCycles } from "./tours";

/** Tours of these names. The one with none is called "Showcase tour" on screen. */
const named = (...names: (string | undefined)[]): Tours => names.map((name, at) => ({ id: `t${at}`, ...(name && { name }) }));

describe("newTourName", () => {
  it("is the first number no tour has yet", () => {
    expect(newTourName(named(undefined))).toBe("Tour 2");
    expect(newTourName(named(undefined, "Tour 2", "Tour 4"))).toBe("Tour 3");
  });
});

describe("copyName", () => {
  it.each([
    [undefined, [], "Showcase tour 2"],
    ["Customer film", [], "Customer film 2"],
    ["Customer film 2", ["Customer film", "Customer film 3"], "Customer film 4"],
    ["Station 4", [], "Station 5"],
    ["Fair 2026", [], "Fair 2026 2"],
  ])("counts on from the name %s, past those that are there", (name, others, copy) => {
    expect(copyName({ name }, named(name, ...others))).toBe(copy);
  });

  it("makes room for the number in a name as long as one may be", () => {
    const name = "a".repeat(TOUR_NAME_MAX);
    const copy = copyName({ name }, named(name));
    expect(copy).toBe(`${"a".repeat(TOUR_NAME_MAX - 2)} 2`);
    expect(copyName({ name }, named(name, copy))).toBe(`${"a".repeat(TOUR_NAME_MAX - 2)} 3`);
  });
});

describe("ofAllCycles", () => {
  it("is the one tour a module starts with while nothing is kept", () => {
    expect(ofAllCycles(undefined)).toEqual([{ id: FIRST_TOUR }]);
    expect(ofAllCycles([{ id: FIRST_TOUR }, { id: "c2", cycle: "c2" }])).toEqual([{ id: FIRST_TOUR }]);
  });

  it("is the same whatever order the cycles are in, and keeps the order within one", () => {
    const [first, second] = [[{ id: "b" }, { id: "a" }], [{ id: "d", cycle: "c2" }, { id: "c", cycle: "c2" }]];
    expect(ofAllCycles([...second, ...first])).toEqual([...first, ...second]);
    expect(ofAllCycles([...first, ...second])).toEqual([...first, ...second]);
  });
});
