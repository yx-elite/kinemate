import type { ConceptIdea } from "@kinemate/schema";

// Small mechanisms for the tests, each of its own kind.

const size = (name: string, value: number, unit = "mm", least = 0) => ({ name, label: name, value, min: least, max: value * 3, unit, why: "test" });
const talk = { how: "test", good: ["a", "b"], weak: "c", parts: 20 };

/** An arm on a cylinder and a drive that turns: it takes a plate at A, lifts it over two pins and sets it down at B. */
export const swingArm = (): ConceptIdea => ({
  ...talk,
  id: "swing_arm",
  name: "Swing arm",
  views: ["front", "top"],
  sizes: [size("arm", 250, "mm", 120), size("lift", 50, "mm", 5), size("swing", 90, "deg", 20), size("table_h", 180, "mm", 60)],
  points: [
    { name: "foot", at: [0, 0, 0] },
    { name: "head", at: [0, 0, "table_h + 60"] },
    { name: "tip", at: ["arm", 0, "table_h + 60"] },
    { name: "cup", at: ["arm", 0, "table_h + 2"] },
    { name: "a", at: ["arm", 0, 0] },
    { name: "b", at: ["arm * cos(swing)", "arm * sin(swing)", 0] },
  ],
  bodies: [
    { id: "base", name: "Base", kind: "frame", boxes: [{ at: "foot", size: [120, 120, 20] }] },
    { id: "column", name: "Column", kind: "moves", lines: [[[0, 0, "table_h - 20"], "head"]], kg: 2 },
    { id: "arm", name: "Arm", kind: "moves", lines: [["head", "tip", "cup"]], grip: { at: "cup", by: "suction" }, kg: 1.5 },
    { id: "table_a", name: "Table A", kind: "place", boxes: [{ at: "a", size: [180, 130, "table_h"] }] },
    { id: "table_b", name: "Table B", kind: "place", boxes: [{ at: "b", size: [180, 130, "table_h"] }, { at: ["arm * cos(swing) + 58", "arm * sin(swing)", "table_h"], size: [6, 6, 30] }] },
    { id: "plate", name: "Plate", kind: "product", boxes: [{ at: ["arm", 0, "table_h"], size: [150, 100, 2] }], on: "table_a", kg: 1 },
  ],
  joints: [
    { id: "up", name: "Lift", kind: "slide", moves: "column", at: [0, 0, 100], axis: "+z", from: 0, to: "lift", go: "Lift", back: "Lower", drive: { by: "cylinder", from: [0, 0, 20], to: [0, 0, "table_h - 20"] } },
    { id: "round", name: "Swing", kind: "turn", moves: "arm", on: "column", at: "head", axis: "+z", from: 0, to: "swing", go: "Swing to B", back: "Swing to A", drive: { by: "motor" } },
  ],
  cycle: [
    { hold: "plate", by: "arm", time: 0.3 },
    { joint: "up", to: "lift", time: 0.5 },
    { joint: "round", to: "swing", time: 0.8 },
    { joint: "up", to: 0, time: 0.5 },
    { hold: "plate", by: "table_b", time: 0.2 },
    { joint: "up", to: "lift", time: 0.5 },
    { joint: "round", to: 0, time: 0.8 },
    { joint: "up", to: 0, time: 0.5 },
  ],
});

/** A motor's crank pushes a slide over a rod: a loop of three with one drive. */
export const crankSlide = (): ConceptIdea => ({
  ...talk,
  id: "crank_slide",
  name: "Crank and slide",
  views: ["front"],
  sizes: [size("crank", 40, "mm", 10), size("rod", 130, "mm", 20), size("high", 120)],
  points: [
    { name: "shaft", at: [0, 0, "high"] },
    { name: "crankpin", at: [0, 0, "high + crank"] },
    { name: "wrist", at: ["sqrt(rod ^ 2 - crank ^ 2)", 0, "high"] },
  ],
  bodies: [
    { id: "frame", name: "Frame", kind: "frame", lines: [[[0, 0, 0], "shaft"]], boxes: [{ at: [220, 0, 0], size: [140, 60, "high - 15"] }] },
    { id: "crank", name: "Crank", kind: "moves", lines: [["shaft", "crankpin"]], kg: 0.5 },
    { id: "rod", name: "Rod", kind: "moves", lines: [["crankpin", "wrist"]], kg: 0.4 },
    { id: "pusher", name: "Pusher", kind: "moves", boxes: [{ at: ["sqrt(rod ^ 2 - crank ^ 2) + 15", 0, "high - 15"], size: [50, 40, 30] }], kg: 1 },
  ],
  joints: [
    { id: "turn", name: "Crank", kind: "turn", moves: "crank", at: "shaft", axis: "-y", from: 0, to: 360, drive: { by: "motor" } },
    { id: "rod_turn", name: "Rod", kind: "turn", moves: "rod", on: "crank", at: "crankpin", axis: "-y", from: -180, to: 180, pin: { to: "pusher", at: "wrist" } },
    { id: "push", name: "Push", kind: "slide", moves: "pusher", at: "wrist", axis: "+x", from: -200, to: 200 },
  ],
  cycle: [{ joint: "turn", to: 360, time: 1 }],
});

/** Three links on two pivots, drawn by their lengths: the point where two of them meet is worked out. */
export const fourBar = (): ConceptIdea => ({
  ...talk,
  id: "four_bar",
  name: "Four-bar",
  views: ["front"],
  sizes: [size("short", 50, "mm", 10), size("coupler", 140, "mm", 20), size("rocker", 110, "mm", 20), size("apart", 150, "mm", 20)],
  points: [
    { name: "o", at: [0, 0, 100] },
    { name: "a", at: [0, 0, "100 + short"] },
    { name: "d", at: ["apart", 0, 100] },
    { name: "b", meets: { a: "a", long: "coupler", b: "d", far: "rocker", side: "+z" } },
  ],
  bodies: [
    { id: "frame", name: "Frame", kind: "frame", lines: [[[0, 0, 0], "o"], [["apart", 0, 0], "d"]] },
    { id: "crank", name: "Crank", kind: "moves", lines: [["o", "a"]] },
    { id: "coupler", name: "Coupler", kind: "moves", lines: [["a", "b"]] },
    { id: "rocker", name: "Rocker", kind: "moves", lines: [["d", "b"]] },
  ],
  joints: [
    { id: "turn", name: "Crank", kind: "turn", moves: "crank", at: "o", axis: "-y", from: 0, to: 360, drive: { by: "motor" } },
    { id: "link", name: "Coupler", kind: "turn", moves: "coupler", on: "crank", at: "a", axis: "-y", from: -180, to: 180, pin: { to: "rocker", at: "b" } },
    { id: "rock", name: "Rocker", kind: "turn", moves: "rocker", at: "d", axis: "-y", from: -180, to: 180 },
  ],
  cycle: [{ joint: "turn", to: 360, time: 2 }],
});

/** A cylinder that swings pushes a lever with a weight at its end. */
export const lever = (): ConceptIdea => ({
  ...talk,
  id: "lever",
  name: "Lever",
  views: ["front"],
  sizes: [size("long", 300, "mm", 100), size("near", 100, "mm", 40), size("angle", 60, "deg", 10)],
  points: [{ name: "pivot", at: [0, 0, 200] }, { name: "end", at: ["long", 0, 200] }, { name: "pushed", at: ["near", 0, 200] }],
  bodies: [
    { id: "frame", name: "Frame", kind: "frame", lines: [[[0, 0, 0], "pivot"]] },
    { id: "lever", name: "Lever", kind: "moves", lines: [["pivot", "pushed", "end"]] },
    { id: "load", name: "Load", kind: "product", boxes: [{ at: "end", size: [40, 40, 40] }], on: "lever", kg: 10 },
  ],
  joints: [{ id: "tip", name: "Tip", kind: "turn", moves: "lever", at: "pivot", axis: "-y", from: 0, to: "angle", drive: { by: "cylinder", from: ["near", 0, 20], to: "pushed" } }],
  cycle: [{ joint: "tip", to: "angle", time: 1 }, { joint: "tip", to: 0, time: 1 }],
});
