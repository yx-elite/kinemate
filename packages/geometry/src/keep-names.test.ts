import { filmHides, hiddenBy, LookFile, type TourShot } from "@kinemate/schema";
import { expect, test } from "vitest";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import { before, cell, machine, revised, update } from "./test-cell.ts";
import type { Point } from "./part-tree.ts";
import { block, listOf, type Placed } from "./test-parts.ts";

// Lists of parts, such as the ones a tour hides, on a newer revision. What a person hid may be in no file a
// customer gets.
const CABINET = "Cell/Cabinet (SUB):1";
const FENCE = "Cell/Fence (SUB):1";
const LAMP = `${FENCE}/Lamp (SUB):1`;
const shot = { id: "s1", title: "Overview", from: [0, -1, 0], move: "hold", seconds: 4 } as const;
const modules = [0, 1, 2, 3, 4].map((at) => `Module ${at}:1`);
const touring = (hides: string[], more: Partial<TourShot> = {}) => ({ ...machine, look: LookFile.parse({ format: 1, tours: [{ id: "showcase", hides, shots: [{ ...shot, ...more }] }] }) });
/** What the tour hides on `parts`, by its names and part by part. */
function hidden(parts: Placed[], hides: string[], more: Partial<TourShot> = {}) {
  const updated = update(parts, { work: touring(hides, more) });
  const [tour] = updated.machine.look.tours!;
  const isHidden = hiddenBy(filmHides(tour!, tour!.shots![0]!));
  return { ids: updated.ids, names: tour!.hides, gone: updated.after.parts.flatMap(({ path }) => (isHidden(path) ? [path] : [])) };
}

/** What a tour that hid `hides` in `old` hides in `parts`. */
const hiddenNow = (old: Placed[], parts: Placed[], hides: string[]) => {
  const [older, newer] = [listOf(old), listOf(parts)];
  return keepWork({ match: matchParts(older, newer), before: older, after: newer, up: "z" }, touring(hides)).machine.look.tours![0]!.hides;
};

test("what is hidden stays hidden when its sub-assembly is dissolved, or a part of it is in another one now", () => {
  const loose = hidden(revised(({ path }) => (path.startsWith(CABINET) ? { path: path.replace(CABINET, "Cell") } : undefined)), [CABINET]);
  expect(loose.names!.toSorted()).toEqual(modules.map((name) => `Cell/${name}`));
  expect(loose.ids).toEqual([]);
  const other = hidden(revised(({ path }) => (path === `${CABINET}/Module 2:1` ? { path: `${FENCE}/Module 2:1` } : undefined)), [CABINET]);
  expect(other.names).toEqual([CABINET, `${FENCE}/Module 2:1`]);
  // The other way round, what nobody hid stays in the film.
  const joined = hidden(revised(({ path }) => (path === `${FENCE}/Post:1` ? { path: `${CABINET}/Post:1` } : undefined)), [CABINET]);
  expect(joined.gone).toEqual(modules.map((name) => `${CABINET}/${name}`));
});

test("a new part in the place of a hidden one, or in a sub-assembly that is hidden, is hidden too", () => {
  const box = block([400, 400, 500], { name: "Drive Box" });
  const secret: Placed = { path: "Cell/Drive 4711:1", shape: block([60, 50, 40], { name: "Drive 4711" }), at: [1500, 0, 100] };
  const kept = (parts: Placed[]) => hiddenNow([...cell, secret], parts, [secret.path]);
  expect(kept([...cell, { path: "Cell/Drive 8000:1", shape: box, at: [1520, 20, 120] }])).toEqual(["Cell/Drive 8000:1"]);
  // A new part anywhere else is nobody's secret.
  expect(kept([...cell, { path: "Cell/Bin:1", shape: box, at: [-1500, 1000, 250] }])).toBeUndefined();
  const added: Placed = { path: `${CABINET}/Valve:1`, shape: block([45, 45, 45]), at: [-500, -900, 400] };
  expect(hidden([...cell, added], [CABINET]).names).toEqual([CABINET]);
  expect(hidden([...cell, added], modules.map((name) => `${CABINET}/${name}`)).gone).toContain(added.path);
});

test("a hidden part in its next size stays hidden wherever it stands now, and so does a whole sub-assembly", () => {
  const drive = (number: number, folder: string, sides: Point, at: Point): Placed => ({ path: `${folder}/Drive ${number}:1`, shape: block(sides, { name: `Drive ${number}` }), at });
  const old = [...cell, drive(4711, CABINET, [60, 50, 40], [-500, -900, 400])];
  const next = (folder: string, away: number) => hiddenNow(old, [...cell, drive(4712, folder, [90, 70, 60], [-500 - away, -900, 400])], [`${CABINET}/Drive 4711:1`]);
  for (const away of [60, 300]) expect(next(CABINET, away)).toEqual([`${CABINET}/Drive 4712:1`]);
  expect(next(FENCE, 900)).toEqual([`${FENCE}/Drive 4712:1`]);
  // With one in its own cabinet, the same drive in another place is another one.
  const two = [...cell, drive(4712, CABINET, [90, 70, 60], [-800, -900, 400]), drive(4713, FENCE, [80, 80, 80], [900, -900, 400])];
  expect(hiddenNow(old, two, [`${CABINET}/Drive 4711:1`])).toEqual([`${CABINET}/Drive 4712:1`]);

  const unit = (number: number, x: number): Placed[] => [["Motor", 60], ["Gear", 35]].map(([name, side], at) => ({ path: `Cell/Drive Unit ${number} (SUB):1/${name}-${number}${at}:1`, shape: block([side as number, 50 + number / 100, 40], { name: `${name}` }), at: [x + at * 70, 1200, 100] }));
  expect(hiddenNow([...cell, ...unit(4711, 0)], [...cell, ...unit(5900, 400)], ["Cell/Drive Unit 4711 (SUB):1"])).toEqual(["Cell/Drive Unit 5900 (SUB):1"]);
});

test("in doubt which part a hidden one is now, both are hidden", () => {
  const match = { ...matchParts(before, before), unsure: [{ old: [`${FENCE}/Post:1`, `${FENCE}/Post:2`], new: [`${FENCE}/Post:1`, `${FENCE}/Post:2`] }] };
  const { machine: now, questions } = keepWork({ match, before, after: before, up: "z" }, touring([`${FENCE}/Post:1`]));
  expect(questions).toEqual([]);
  expect(now.look.tours![0]!.hides).toEqual([`${FENCE}/Post:1`, `${FENCE}/Post:2`]);
});

test("a shot that shows a part of what its tour hides still shows only that one", () => {
  const { gone } = hidden(revised(({ path }) => (path.startsWith(CABINET) ? { path: path.replace(CABINET, "Cell") } : undefined)), [CABINET], { shows: [`${CABINET}/Module 1:1`] });
  expect(gone).toEqual(modules.filter((_, at) => at !== 1).map((name) => `Cell/${name}`));
});

test("a step sees through its parts wherever they are now, and a view shows what it showed", () => {
  const loose = revised(({ path }) => (path.startsWith(LAMP) ? { path: path.replace(LAMP, FENCE) } : undefined));
  const updated = update(loose, { work: { ...machine, look: LookFile.parse({ format: 1, materials: { byPart: { [LAMP]: { finish: "glass" } } }, views: [{ id: "v1", name: "Lamp", position: [0, -3, 1], target: [1.5, -1.3, 1], parts: [LAMP] }] }) } });
  expect(updated.motion.steps.find(({ id }) => id === "swing")?.seeThrough?.parts).toEqual([`${FENCE}/Post:2`, `${FENCE}/Foot:1`, `${FENCE}/Red:1`]);
  expect(updated.machine.look.views![0]!.parts).toEqual([`${FENCE}/Foot:1`, `${FENCE}/Red:1`]);
  expect(updated.machine.look.materials!.byPart).toEqual({ [`${FENCE}/Red:1`]: { finish: "glass" }, [`${FENCE}/Foot:1`]: { finish: "glass" } });
});

/** The materials that `byPart` became, for posts of one shape at the paths `was` that are at the paths `is` now, or gone: null. */
function postsKeep(byPart: object, posts: [was: string, is: string | null][]) {
  const shape = block([40, 40, 900], { name: "Post" });
  const others = cell.filter(({ path }) => !path.startsWith("Cell/Fence"));
  const placed = (end: 0 | 1) => listOf([...others, ...posts.flatMap((post, at): Placed[] => { const path = post[end]; return path === null ? [] : [{ path, shape, at: [3000 + at * 400, 0, 450] }]; })]);
  const [older, newer] = [placed(0), placed(1)];
  const look = LookFile.parse({ format: 1, materials: { byPart } });
  return keepWork({ match: matchParts(older, newer), before: older, after: newer, up: "z" }, { motion: null, look, placement: { format: 1 } }).machine.look.materials!.byPart!;
}

test("a sub-assembly that came apart keeps the materials it showed, whichever was chosen last", () => {
  // One post has a choice of its own, so both copies show glass, though steel was chosen after it.
  const kept = postsKeep({ "Cell/Rack (SUB):1/Post:1": { finish: "glass" }, "Cell/Rack (SUB):1": { finish: "steel" } }, [["Cell/Rack (SUB):1/Post:1", "Cell/Post:1"], ["Cell/Rack (SUB):1/Post:2", "Cell/Post:2"]]);
  expect(Object.values(kept).at(-1)).toEqual({ finish: "glass" });
});

test("a copy that is left keeps the material that was chosen last on the ones that are gone", () => {
  const kept = postsKeep({ "Cell/Post:1": { finish: "steel" }, "Cell/Post:2": { finish: "glass" } }, [["Cell/Post:1", null], ["Cell/Post:2", null], ["Cell/Post:3", "Cell/Post:3"]]);
  expect(kept).toEqual({ "Cell/Post:3": { finish: "glass" } });
});
