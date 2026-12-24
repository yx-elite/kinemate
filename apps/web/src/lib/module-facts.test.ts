import { describe, expect, it } from "vitest";
import { countOf, factsLine, moduleFolder } from "./module-facts";

describe("factsLine", () => {
  it("says what a machine is, and what is missing", () => {
    expect(factsLine({ revision: "rev01", parts: 9292, cycle: null })).toBe("9,292 parts · No motion yet");
    expect(factsLine({ revision: "rev01", parts: 1, cycle: 70.66 })).toBe("1 part · 70.7 s");
    expect(factsLine({ revision: "rev02", parts: null, cycle: 3 })).toBe("rev02 isn't processed yet");
    expect(factsLine({ revision: null, parts: null, cycle: null })).toBe("No STEP file yet");
  });
});

it("counts one and many", () => {
  expect([countOf(1, "module"), countOf(0, "module"), countOf(1200, "module")]).toEqual(["1 module", "0 modules", "1,200 modules"]);
});

it("writes a module's folder the way its workspace's path is, with a short way to show it", () => {
  expect(moduleFolder({ path: "/Users/you/Work/Line.kinemate/", folder: "~/Work" }, "infeed")).toEqual({ path: "/Users/you/Work/Line.kinemate/modules/infeed", start: "~/Work/Line.kinemate", end: "/modules/infeed" });
  expect(moduleFolder({ path: "D:\\Work\\Line.kinemate", folder: "D:\\Work" }, "infeed")).toEqual({ path: "D:\\Work\\Line.kinemate\\modules\\infeed", start: "D:\\Work\\Line.kinemate", end: "\\modules\\infeed" });
  expect(moduleFolder({ path: "/Line.kinemate" }, "infeed").start).toBe("/Line.kinemate");
});
