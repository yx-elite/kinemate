import { expect, test } from "vitest";
import { newPaths, type PartsMatch } from "./parts-match.ts";

const match: PartsMatch = {
  shift: [0, 0, 0],
  parts: [{ old: "Line A/Frame:1/Leg:1", new: "Line B/Base:1/Leg:4" }],
  assemblies: [
    { old: "Line A", new: "Line B", renamed: true },
    { old: "Line A/Frame:1", new: "Line B/Base:1", renamed: true },
    { old: "Line A/Frame:1/Tray:1", new: "Line B/Tray:1", regrouped: true },
  ],
  removed: { parts: ["Line A/Frame:1/Cover:1"], assemblies: ["Line A/Scanner:1"] },
  added: { parts: [], assemblies: [] },
  unsure: [{ old: ["Line A/Sensor:1"], new: ["Line B/Sensor:1", "Line B/Switch:1"] }],
};
const find = newPaths(match);

test("a path that is in no list follows the sub-assembly that holds it", () => {
  expect(find("Line A/Frame:1/Leg:1")).toBe("Line B/Base:1/Leg:4");
  expect(find("Line A/Frame:1/Leg:2")).toBe("Line B/Base:1/Leg:2");
  expect(find("Line A/Frame:1/Tray:1/Lid:1")).toBe("Line B/Tray:1/Lid:1");
  expect(find("Line A")).toBe("Line B");
  expect(find("Another line/Leg:1")).toBe("Another line/Leg:1");
});

test("what was removed or is unsure has no new path, and neither has anything in it", () => {
  expect(find("Line A/Frame:1/Cover:1")).toBeNull();
  expect(find("Line A/Scanner:1/Lens:1")).toBeNull();
  expect(find("Line A/Sensor:1")).toBeNull();
});
