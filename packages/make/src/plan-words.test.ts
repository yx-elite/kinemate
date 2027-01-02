import { expect, it } from "vitest";
import { smallPlan } from "./plan.test-data.ts";
import { helperParts, sizeProblems } from "./plan-words.ts";

const named = (id: string, name: string, does = "Holds the plate.") => helperParts({ parts: [{ id, name, does }] });

it("knows a part that only helps to plan from a part of the machine", () => {
  expect(named("probe_ring", "Ring")).toEqual(["probe_ring"]);
  expect(named("ring", "Probe Ring")).toEqual(["ring"]);
  expect(named("pin_b", "Pin", "Only to find where the holes are.")).toEqual(["pin_b"]);
  expect(named("block", "Block", "Is removed later.")).toEqual(["block"]);
  for (const name of ["Template Plate", "Temperature Sensor", "Contemporary Cover", "Locating Pin"]) expect(named(name.toLowerCase().replaceAll(" ", "_"), name)).toEqual([]);
  expect(helperParts(smallPlan())).toEqual([]);
  expect(helperParts({ parts: "[]" })).toEqual([]);
});

it("finds a unit that stands in a label, and a count that is none", () => {
  const faults = (label: string, value: number, unit: string) => sizeProblems({ sizes: [{ name: "a", label, value, min: 0, max: 99, unit, why: "Given" }], derived: [] }).length;
  expect([faults("Rotary drive size, Nm", 15, "pcs"), faults("Friction (no unit)", 1, "none"), faults("Worm gear efficiency", 0.7, "pcs"), faults("Peak speed, rad/s", 3, "none"), faults("Swung inertia, kgm2", 1, "none"), faults("Width (mm)", 1, "mm")]).toEqual([1, 1, 1, 1, 1, 1]);
  expect([faults("Rotary drive torque", 15, "Nm"), faults("Teeth", 36, "pcs"), faults("Friction", 0.3, "none"), faults("Time for a turn", 1, "s"), faults("Air pressure, left", 6, "bar")]).toEqual([0, 0, 0, 0, 0]);
});
