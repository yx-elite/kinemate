import { expect, it } from "vitest";
import { BODY, foldAt, FOLDS, foldedWords, GHOST, LINES, type MakeEntry, type MakeSheet, newFolded, OUT, standAt, standView } from "./make-build.ts";

const entry: MakeEntry = { copy: "a#1", way: [0, 0, 1], far: 100, small: false, from: 1, slides: 2, home: 3 };
const at = (seconds: number, still = false, one = entry) => {
  const into = new Float32Array(4);
  standAt(one, seconds, still, into);
  return { out: into[OUT]!, body: into[BODY]!, lines: into[LINES]!, ghost: into[GHOST]! };
};

it("turns from lines into a solid where it stands clear, then slides home", () => {
  expect(at(0)).toEqual({ out: 100, body: 0, lines: 0, ghost: 1 });
  const early = at(1.35);
  expect(early.out).toBe(100);
  expect(early.lines).toBeGreaterThan(early.body + 0.3);
  // It is solid before it goes, and its outline stays until it comes near.
  expect(at(2)).toEqual({ out: 100, body: 1, lines: 1, ghost: 1 });
  expect(at(2.5).out).toBeGreaterThan(0);
  expect(at(3)).toEqual({ out: 0, body: 1, lines: 1, ghost: 0 });
  // Inside its drawing its own edges would be hidden. They come back once the drawing is gone, and by then it is home but for a hair.
  expect(at(2.5).lines).toBe(0);
  expect(at(2.8).ghost).toBeCloseTo(0);
  expect(at(2.8).out).toBeLessThan(1);
});

it("leaves the way it came, and its drawing is there again once it is out", () => {
  const leaves = (seconds: number) => at(seconds, false, { ...entry, from: Infinity, slides: Infinity, home: Infinity, out: { way: [0, 0, 1], far: 100, from: 1, gone: 2, hidden: 2.5 } });
  expect(leaves(1)).toEqual({ out: 0, body: 1, lines: 1, ghost: 0 });
  expect(leaves(1.5)).toMatchObject({ body: 1, ghost: 0 });
  expect(leaves(2)).toMatchObject({ out: 100, body: 1 });
  expect(leaves(2.5)).toMatchObject({ body: 0, ghost: 1 });
});

it("only fades in its place with no way in, or for someone who asked for less motion", () => {
  for (const seconds of [1, 1.5, 2, 2.5]) {
    expect(at(seconds, true).out).toBe(0);
    expect(at(seconds, false, { ...entry, far: 0 }).out).toBe(0);
  }
  expect(at(2, true)).toMatchObject({ body: 1, ghost: 0 });
});

it("has no outline of a screw before it comes", () => {
  expect(at(0, false, { ...entry, small: true }).ghost).toBe(0);
});

const view = (id: "front" | "side" | "top", by: [number, number]) => ({ id, by, from: [-100, 0], to: [100, 300], lines: { body: new Float32Array(), detail: new Float32Array(), product: new Float32Array(), far: new Float32Array() }, bodies: new Float32Array() }) as const;
const sheet: MakeSheet = { zero: [0, 0], scale: 1, ground: 0, views: [view("top", [0, 0]), view("front", [0, 260]), view("side", [420, 260])] };
/** Where the point `u`, `v` of a view is. */
function on(id: string, walls: number, u: number, v: number) {
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  standView(sheet, sheet.views.find((one) => one.id === id)!, walls, m);
  return [0, 1, 2].map((i) => Math.round(m[i]! * u + m[4 + i]! * v + m[12 + i]!) || 0);
}

it("lies flat as on the sheet at first", () => {
  expect(on("top", 0, 30, 40)).toEqual([30, 40, 0]);
  expect(on("front", 0, 30, 40)).toEqual([30, 300, 0]);
  expect(on("side", 0, 30, 40)).toEqual([450, 300, 0]);
});

it("stands each outline right behind and beside its part once the walls are up", () => {
  // The machine's point x 30, y -50, z 200 is at 30, -50 in the top view, at 30, 200 in the front one and at 50, 200 in the side one.
  expect(on("top", 1, 30, -50)).toEqual([30, -50, 0]);
  expect(on("front", 1, 30, 200)).toEqual([30, 260, 200]);
  expect(on("side", 1, 50, 200)).toEqual([160, -50, 200]);
});

it("moves nothing until the page's words go, and leaves only the machine at the end", () => {
  const folded = newFolded();
  foldAt(0.1, { long: 5 }, 0, folded);
  expect(folded).toEqual(newFolded());
  expect(foldedWords(0.1)).toBe(1);
  foldAt(FOLDS.done, { long: 5 }, 6, folded);
  expect(folded).toEqual({ camera: 1, walls: 1, leave: 0, floor: 0, grid: 1, spread: 0, rise: 1, solid: 1 });
  expect(foldedWords(1)).toBe(0);
});

it("keeps the grid all the way, and lets the top view go as the machine rises out of it", () => {
  const folded = newFolded();
  let was = { grid: 0, floor: 1 };
  for (let at = 0; at <= FOLDS.done; at += 0.05) {
    foldAt(at, null, 0, folded);
    expect(folded.grid).toBeGreaterThan(0.5);
    expect(folded.grid).toBeGreaterThanOrEqual(was.grid);
    expect(folded.floor).toBeLessThanOrEqual(was.floor);
    was = { ...folded };
  }
  expect(was.floor).toBe(0);
  // While parts are still to come, it stays on the floor for them.
  foldAt(FOLDS.done, { long: 5 }, 2, folded);
  expect(folded.floor).toBeGreaterThan(0.3);
});
