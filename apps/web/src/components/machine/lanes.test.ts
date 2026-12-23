import type { MotionFile } from "@kinemate/schema";
import { expect, it } from "vitest";
import { lanePath, lanesOf } from "./lanes";

const group = (id: string, kind: "slide" | "turn" | "carried" = "slide") => ({ id, name: `The ${id}`, kind }) as MotionFile["groups"][number];
/** A move of `group` from second `at` for `time` seconds. */
const move = (group: string, at: number, time: number) => ({ id: `${group}-${at}`, do: "move", group, to: 1, time, start: { first: true, wait: at } }) as MotionFile["steps"][number];
const motion = (groups: MotionFile["groups"], steps: MotionFile["steps"]) => ({ belts: [], groups, stations: [], steps });

it("shows when each row moves, as shares of the cycle, and draws moves with no pixel between them as one", () => {
  const lanes = lanesOf(motion([group("lift"), group("arm", "turn")], [move("lift", 0, 2), move("lift", 2.01, 2), move("lift", 8, 2), move("arm", 5, 1)]));
  expect(lanes.map(({ name, runs }) => [name, runs.map(({ from, to }) => [from, to].map((share) => Math.round(share * 1000) / 1000))])).toEqual([
    ["The lift", [[0, 0.401], [0.8, 1]]],
    ["The arm", [[0.5, 0.6]]],
  ]);
  expect(new Set(lanes.map(({ hue }) => hue)).size).toBe(2);
});

it("keeps the five rows that move the most, in the timeline's order, without what is carried", () => {
  const names = ["a", "b", "c", "d", "e", "f"];
  const lanes = lanesOf(motion([...names.map((name) => group(name)), group("box", "carried")], names.map((name, at) => move(name, at, name === "b" ? 0.1 : 1))));
  expect(lanes.map(({ id }) => id)).toEqual(["a", "c", "d", "e", "f"]);
});

it("has nothing to show for a machine with no steps", () => {
  expect(lanesOf(motion([group("lift")], []))).toEqual([]);
});

it("draws a move too short to see at least 3 wide", () => {
  expect(lanePath({ runs: [{ from: 0.1, to: 0.1001 }, { from: 0.5, to: 1 }] })).toBe("M100.0 0h3.0v1h-3.0zM500.0 0h500.0v1h-500.0z");
});
