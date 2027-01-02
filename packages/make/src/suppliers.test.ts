import { expect, it } from "vitest";
import { askedKind, makerIn, makerWords, SUPPLIES } from "./suppliers.ts";

it("lists the makers of the data files", () => expect(SUPPLIES).toEqual({ air: ["Festo"], profiles: ["PBA"] }));

it("asks only when nobody was named and nothing was chosen", () => {
  expect(askedKind("a table that lifts boxes")).toBe("air");
  expect(askedKind("a table with festo cylinders")).toBeNull();
  expect(askedKind("SMC cylinders, please")).toBeNull();
  expect(askedKind("a table for a manifesto")).toBe("air");
  expect(askedKind("a table", { air: "auto" })).toBeNull();
});

it("reads the maker out of an answer, and keeps one it has no data of", () => {
  expect([makerIn("air", "Festo, please"), makerIn("air", null), makerIn("air", " Other ")]).toEqual(["Festo", "auto", "Other"]);
});

it("tells Kinora whom to take, and never to make up a maker without data", () => {
  expect(makerWords("", { air: "Festo", profiles: "auto" })).toBe("\n\n(Take cylinders and fittings of Festo.)");
  expect(makerWords("cylinders of SMC")).toContain("no data sheet of SMC here");
  expect(makerWords("", { air: "Other" })).toContain("no data sheet of Other here");
  expect(makerWords("a table")).toBe("");
});
