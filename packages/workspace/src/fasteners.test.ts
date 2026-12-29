import type { PartsFile, Shape } from "@kinemate/schema";
import { expect, test } from "vitest";
import { fastenerList, withMarks } from "./fasteners.ts";

const shape = (name: string, fastener: Shape["fastener"]): Shape => ({ name, volume: 1, area: 1, moments: [1, 1, 1], box: [[0, 0, 0], [1, 1, 1]], triangles: 0, colour: null, fastener });
const place = (path: string, shape: string) => ({ path, shape, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], box: [[0, 0, 0], [1, 1, 1]] as PartsFile["parts"][number]["box"], center: [0, 0, 0] as [number, number, number] });
const parts: PartsFile = {
  format: 1,
  sha256: "0".repeat(64),
  recipe: 3,
  units: "mm",
  shapes: { s1: shape("SHCS M6", "sure"), s2: shape("Odd ring", "maybe"), s3: shape("Frame", null), s4: shape("SHCS M6", null) },
  parts: [place("M/SHCS M6:1", "s1"), place("M/SHCS M6:2", "s1"), place("M/Odd ring:1", "s2"), place("M/Frame:1", "s3"), place("M/Sub/SHCS M6:1", "s4")],
  skipped: [],
};

test("lists each fastener once by name, with every copy, and leaves out the parts that are none", () => {
  expect(fastenerList(parts)).toEqual({
    parts: [
      // A second shape of the same name counts as the surer one.
      { name: "SHCS M6", found: "sure", marked: null, paths: ["M/SHCS M6:1", "M/SHCS M6:2", "M/Sub/SHCS M6:1"] },
      { name: "Odd ring", found: "maybe", marked: null, paths: ["M/Odd ring:1"] },
    ],
  });
});

test("the builder's answers come with the list, also for a part Kinemate found nothing about", () => {
  const { parts: listed } = fastenerList(parts, { "Odd ring": false, Frame: true });
  expect(listed.map(({ name, marked }) => [name, marked])).toEqual([["SHCS M6", null], ["Odd ring", false], ["Frame", true]]);
  // A part named like something every object has is no answer.
  expect(fastenerList(parts, {}).parts.find((part) => part.name === "constructor")).toBeUndefined();
});

test("an answer is set, changed or taken back, and no answers left is none at all", () => {
  expect(withMarks(undefined, [{ name: "Odd ring", fastener: true }])).toEqual({ "Odd ring": true });
  expect(withMarks({ "Odd ring": true, Frame: false }, [{ name: "Odd ring", fastener: false }])).toEqual({ Frame: false, "Odd ring": false });
  expect(withMarks({ "Odd ring": true }, [{ name: "Odd ring", fastener: null }])).toBeUndefined();
  // Several at once, and the last one counts.
  expect(withMarks({ Frame: false }, [{ name: "Pin", fastener: true }, { name: "Frame", fastener: null }, { name: "Pin", fastener: false }])).toEqual({ Pin: false });
  // Any name is kept, also one that means something to JavaScript, and none at all.
  expect(Object.entries(withMarks(undefined, [{ name: "__proto__", fastener: false }])!)).toEqual([["__proto__", false]]);
  expect(withMarks(undefined, [{ name: "", fastener: true }])).toEqual({ "": true });
});
