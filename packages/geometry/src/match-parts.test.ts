import type { Part, Shape } from "@kinemate/schema";
import { expect, test } from "vitest";
import { matchParts } from "./match-parts.ts";
import type { PartList, Point } from "./part-tree.ts";

/** A block with these sides, measured from its middle. `lean` moves its centre of volume off that middle, as a hole near one corner does. */
const block = (sides: Point, { lean = [0, 0, 0], ...more }: Partial<Shape> & { lean?: Point } = {}): Shape & { lean: Point } => {
  const [x, y, z] = sides;
  const spread = ([a, b]: number[]) => (x * y * z * (a! ** 2 + b! ** 2)) / 12;
  const moments = [[y, z], [x, z], [x, y]].map(spread).sort((a, b) => a - b) as Point;
  const half = sides.map((side) => side / 2) as Point;
  const box: Shape["box"] = [half.map((side) => -side) as Point, half];
  return { name: "Block", volume: x * y * z, area: 2 * (x * y + y * z + z * x), moments, box, triangles: 12, colour: null, fastener: null, lean, ...more };
};
/** A round bar along its own X. */
const bar = (long: number, radius: number, more: Partial<Shape> = {}) => {
  const volume = Math.PI * radius ** 2 * long;
  const across = (volume * (3 * radius ** 2 + long ** 2)) / 12;
  return block([long, 2 * radius, 2 * radius], { volume, area: 2 * Math.PI * radius * (radius + long), moments: [(volume * radius ** 2) / 2, across, across], ...more });
};
/** `shape` with every measure this share bigger, as a small hole or chamfer changes them. */
const bigger = (shape: Shape & { lean: Point }, share: number) => ({ ...shape, volume: shape.volume * (1 + share) });

/** A part at `at`, turned by so many degrees about the machine's Z. */
type Placed = { path: string; shape: Shape & { lean: Point }; at: Point; turn?: number };

function listOf(placed: Placed[]): PartList {
  const shapes = [...new Set(placed.map(({ shape }) => shape))];
  const parts = placed.map(({ path, shape, at, turn = 0 }): Part => {
    const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    const place = ([x, y, z]: Point): Point => [cos * x - sin * y + at[0], sin * x + cos * y + at[1], z + at[2]];
    const corners = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => place([shape.box[x]![0], shape.box[y]![1], shape.box[z]![2]]))));
    const side = (pick: (...values: number[]) => number) => [0, 1, 2].map((axis) => pick(...corners.map((corner) => corner[axis]!))) as Point;
    const transform = [cos, sin, 0, 0, -sin, cos, 0, 0, 0, 0, 1, 0, ...at, 1];
    return { path, shape: `s${shapes.indexOf(shape)}`, transform, box: [side(Math.min), side(Math.max)], center: place(shape.lean) };
  });
  return { recipe: 1, shapes: Object.fromEntries(shapes.map(({ lean: _, ...shape }, at) => [`s${at}`, shape])), parts };
}

const none = { parts: [], assemblies: [] };
const nothing = { shift: [0, 0, 0], parts: [], assemblies: [], removed: none, added: none, unsure: [] };

const [plate, leg, rail, roller] = [block([400, 300, 20]), block([40, 40, 600]), block([900, 30, 30]), bar(300, 25)];
const screw = bar(12, 4, { fastener: "sure" });
/** A small conveyor: a frame with four legs and two rails, six rollers and eight screws. */
const conveyor: Placed[] = [
  { path: "Line/Base Plate:1", shape: plate, at: [450, 0, -10] },
  ...[[0, -150], [900, -150], [0, 150], [900, 150]].map(([x, y], at): Placed => ({ path: `Line/Frame:1/Leg:${at + 1}`, shape: leg, at: [x!, y!, 300] })),
  ...[-150, 150].map((y, at): Placed => ({ path: `Line/Frame:1/Rail:${at + 1}`, shape: rail, at: [450, y, 615] })),
  ...[0, 1, 2, 3, 4, 5].map((at): Placed => ({ path: `Line/Rollers:1/Roller:${at + 1}`, shape: roller, at: [100 + at * 140, 0, 640], turn: 90 })),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((at): Placed => ({ path: `Line/Frame:1/Screw M8:${at + 1}`, shape: screw, at: [at * 120, 170, 620] })),
];
const before = listOf(conveyor);
/** The conveyor with other values for the parts whose path ends like this. */
const revised = (changes: Record<string, Partial<Placed>>, added: Placed[] = []) =>
  listOf([...conveyor.map((part) => ({ ...part, ...Object.entries(changes).find(([end]) => part.path.endsWith(end))?.[1] })), ...added]);
const without = (end: string) => conveyor.filter(({ path }) => !path.endsWith(end));

test("two equal revisions have nothing to say", () => {
  expect(matchParts(before, listOf(conveyor))).toEqual(nothing);
});

test("a list with no parts matches nothing", () => {
  const all = { parts: before.parts.map(({ path }) => path).sort(), assemblies: ["Line", "Line/Frame:1", "Line/Rollers:1"] };
  const empty = listOf([]);
  expect(matchParts(empty, empty)).toEqual(nothing);
  expect(sorted(matchParts(empty, before))).toEqual({ ...nothing, added: all });
  expect(sorted(matchParts(before, empty))).toEqual({ ...nothing, removed: all });
});
const sorted = (match: ReturnType<typeof matchParts>) => {
  const only = (list: typeof match.added) => ({ parts: list.parts.toSorted(), assemblies: list.assemblies.toSorted() });
  return { ...match, removed: only(match.removed), added: only(match.added) };
};

test("a whole machine drawn somewhere else is one shift, and a part that moved in it moved on top of that", () => {
  const away = conveyor.map((part): Placed => ({ ...part, at: [part.at[0] + 1500, part.at[1] - 800, part.at[2] + 15] }));
  expect(matchParts(before, listOf(away))).toEqual({ ...nothing, shift: [1500, -800, 15] });
  away[0] = { ...away[0]!, at: [1950, -760, 5] };
  expect(matchParts(before, listOf(away))).toEqual({
    ...nothing,
    shift: [1500, -800, 15],
    parts: [{ old: "Line/Base Plate:1", new: "Line/Base Plate:1", moved: { by: [0, 40, 0], turned: false } }],
  });
});

test("a machine where everything has another name still finds every part, also one that moved", () => {
  const names = new Map([["Line", "LN-2"], ["Frame", "A-100"], ["Rollers", "A-200"], ["Base Plate", "P-1"], ["Leg", "P-2"], ["Rail", "P-3"], ["Roller", "P-4"], ["Screw M8", "P-5"]]);
  const rename = (path: string) => path.replace(/[^/:]+/g, (name) => names.get(name) ?? name);
  const match = matchParts(before, listOf(conveyor.map((part) => ({ ...part, path: rename(part.path), at: part.path.endsWith("Plate:1") ? [450, 60, -10] : part.at }))));
  expect(match).toMatchObject({ removed: none, added: none, unsure: [] });
  expect(match.parts.map((pair) => [pair.old, pair.new, pair.renamed]).sort()).toEqual(conveyor.map(({ path }) => [path, rename(path), true]).sort());
  expect(match.parts.filter((pair) => pair.moved)).toEqual([{ old: "Line/Base Plate:1", new: "LN-2/P-1:1", renamed: true, moved: { by: [0, 60, 0], turned: false } }]);
  expect(match.assemblies).toHaveLength(3);
});

test("a row of rollers that moved by one roller moved together, though most places are still taken", () => {
  const match = matchParts(before, listOf(conveyor.map((part) => (part.shape === roller ? { ...part, at: [part.at[0] + 140, 0, 640] } : part))));
  expect(match).toMatchObject({ removed: none, added: none });
  expect(match.parts.map((pair) => [pair.old, pair.new, pair.moved?.by])).toEqual(
    [1, 2, 3, 4, 5, 6].map((copy) => [`Line/Rollers:1/Roller:${copy}`, `Line/Rollers:1/Roller:${copy}`, [140, 0, 0]]),
  );
});

test("a copy is found by its place when the copies got other numbers", () => {
  const swapped: Record<string, Partial<Placed>> = { "Leg:1": { path: "Line/Frame:1/Leg:4" }, "Leg:4": { path: "Line/Frame:1/Leg:1" } };
  expect(matchParts(before, revised(swapped))).toEqual({
    ...nothing,
    parts: [
      { old: "Line/Frame:1/Leg:1", new: "Line/Frame:1/Leg:4" },
      { old: "Line/Frame:1/Leg:4", new: "Line/Frame:1/Leg:1" },
    ],
  });
});

test("one copy less is one part removed, and the others stay", () => {
  expect(matchParts(before, listOf(without("Leg:2")))).toEqual({ ...nothing, removed: { parts: ["Line/Frame:1/Leg:2"], assemblies: [] } });
});

test("a number the program gave a copy with no name isn't a new name", () => {
  const nameless = (from: number) => listOf(conveyor.map((part, at) => ({ ...part, path: part.path.replace(/[^/]+$/, `NAUO${from + at}`) })));
  const match = matchParts(nameless(10), nameless(500));
  expect(match).toMatchObject({ removed: none, added: none, unsure: [], assemblies: [] });
  expect(match.parts).toHaveLength(conveyor.length);
  expect(match.parts.every((pair) => Object.keys(pair).join() === "old,new" && +pair.new.split("NAUO")[1]! === +pair.old.split("NAUO")[1]! + 490)).toBe(true);
});

test("a part with a new shape keeps its name and says how much changed, and longer at one end isn't moved", () => {
  const longer = matchParts(before, revised({ "Rail:1": { shape: block([1000, 30, 30]), at: [500, -150, 615] } }));
  expect(longer.parts).toEqual([{ old: "Line/Frame:1/Rail:1", new: "Line/Frame:1/Rail:1", reshaped: { off: expect.closeTo(0.27, 2), mirrored: false } }]);
  const drilled = matchParts(before, revised({ "Rail:1": { shape: bigger(rail, -0.001) } }));
  expect(drilled.parts).toEqual([{ old: "Line/Frame:1/Rail:1", new: "Line/Frame:1/Rail:1", reshaped: { off: expect.closeTo(0.001, 6), mirrored: false } }]);
});

/** The same part, drawn 300 mm further along X in its own coordinates, and placed so much further back that it is where it was. */
const redrawn = (shape: Placed["shape"], at: Point): Pick<Placed, "shape" | "at"> => {
  const further = ([x, y, z]: Point): Point => [x + 300, y, z];
  return { shape: { ...shape, box: [further(shape.box[0]), further(shape.box[1])], lean: further(shape.lean) }, at: [at[0] - 300, at[1], at[2]] };
};

test("a part drawn anew in its own coordinates is no change, though its triangles then measure up to 0.7 % off", () => {
  const same = { old: "Line/Frame:1/Rail:1", new: "Line/Frame:1/Rail:1" };
  const [rail1, plate1]: Point[] = [[450, -150, 615], [450, 0, -10]];
  expect(matchParts(before, revised({ "Rail:1": redrawn(bigger(rail, 0.007), rail1!) }))).toEqual(nothing);
  // Its triangles put its centre a little off as well.
  expect(matchParts(before, revised({ "Plate:1": { shape: bigger(block([300, 400, 20], { lean: [0.3, 0, 0] }), 0.007), at: plate1!, turn: 90 } }))).toEqual(nothing);
  expect(matchParts(before, revised({ "Rail:1": redrawn(bigger({ ...rail, lean: [0.3, 0, 0] }, 0.007), rail1!) }))).toEqual(nothing);
  // In its old place it has its old triangles, so there the same numbers are a change.
  expect(matchParts(before, revised({ "Rail:1": { shape: bigger(rail, 0.007) } })).parts).toEqual([{ ...same, reshaped: { off: expect.closeTo(0.007, 4), mirrored: false } }]);
  // Drawn anew and 0.2 mm longer: too little for its measures, but its box says so.
  expect(matchParts(before, revised({ "Rail:1": redrawn(block([900.2, 30, 30]), rail1!) })).parts).toEqual([{ ...same, reshaped: { off: expect.closeTo(0.0007, 4), mirrored: false } }]);
});

test("a collar with a slit, drawn anew with the slit elsewhere, isn't turned when it lies as before", () => {
  // Its box is the same whichever way it is drawn, but its centre of volume shows where the slit is.
  const [cos, sin] = [Math.cos((37 * Math.PI) / 180), Math.sin((37 * Math.PI) / 180)];
  const collar = (lean: Point, turn: number) => listOf([...conveyor, { path: "Line/Collar:1", shape: block([60, 60, 15], { lean }), at: [0, 0, 1000], turn }]);
  expect(matchParts(collar([2, 0, 0], 0), collar([2 * cos, 2 * sin, 0], -37))).toEqual(nothing);
  expect(matchParts(collar([2, 0, 0], 0), collar([2, 0, 0], -37)).parts).toMatchObject([{ old: "Line/Collar:1", moved: { turned: true } }]);
});

test("two part lists of different recipes are refused, because their numbers can't be compared", () => {
  expect(() => matchParts(before, { ...listOf(conveyor), recipe: 2 })).toThrow("recipe 1 and recipe 2");
});

test("shapes that each differ a little are not all the same: the first and the last of the row are two parts", () => {
  const [small, middle, big] = [plate, bigger(plate, 0.008), bigger(plate, 0.016)];
  const row = (first: Placed) => listOf([...without("Plate:1"), first, { path: "Line/Cover:1", shape: middle, at: [450, 0, 900] }]);
  const match = matchParts(row({ path: "Line/Tray:1", shape: small, at: [450, 0, -10] }), row({ path: "Line/Lid:1", shape: big, at: [450, 500, 2000] }));
  expect(match).toEqual({ ...nothing, removed: { parts: ["Line/Tray:1"], assemblies: [] }, added: { parts: ["Line/Lid:1"], assemblies: [] } });
});

test("a part turned on the spot is moved, and a round one or a screw turned about its own line isn't", () => {
  const roll = (list: PartList, end: string): PartList => ({
    ...list,
    // A quarter about its own X: its own Y is now where its Z was.
    parts: list.parts.map((part) => (part.path.endsWith(end) ? { ...part, transform: [...part.transform.slice(0, 4), ...part.transform.slice(8, 12), ...part.transform.slice(4, 8).map((value) => -value), ...part.transform.slice(12)] } : part)),
  });
  expect(matchParts(before, revised({ "Plate:1": { turn: 90 } })).parts).toEqual([{ old: "Line/Base Plate:1", new: "Line/Base Plate:1", moved: { by: [0, 0, 0], turned: true } }]);
  expect(matchParts(before, roll(roll(before, "Roller:2"), "Screw M8:3"))).toEqual(nothing);
  expect(matchParts(before, revised({ "Roller:2": { turn: 80 } })).parts).toEqual([
    { old: "Line/Rollers:1/Roller:2", new: "Line/Rollers:1/Roller:2", moved: { by: [0, 0, 0], turned: true } },
  ]);
});

test("a mirror image with the same measures is a new shape", () => {
  const [right, left] = [block([200, 100, 40], { lean: [12, 7, 3] }), block([200, 100, 40], { lean: [-12, 7, 3] })];
  const withBracket = (shape: typeof right) => listOf([...conveyor, { path: "Line/Bracket:1", shape, at: [0, 0, 1000] }]);
  expect(matchParts(withBracket(right), withBracket(left)).parts).toEqual([{ old: "Line/Bracket:1", new: "Line/Bracket:1", reshaped: { off: 0, mirrored: true } }]);
  // Turned half round it leans the other way too, but it is the same bracket.
  const turned = listOf([...conveyor, { path: "Line/Bracket:1", shape: right, at: [0, 0, 1000], turn: 180 }]);
  expect(matchParts(withBracket(right), turned).parts.filter((pair) => pair.reshaped)).toEqual([]);
});

test("a part that could be either of two others is unsure, and never a guess", () => {
  const box = block([50, 60, 70]);
  const old = listOf([...conveyor, { path: "Line/Sensor A:1", shape: box, at: [0, 0, 1000] }]);
  const now = listOf([...conveyor, { path: "Line/Sensor B:1", shape: box, at: [100, 0, 1000] }, { path: "Line/Sensor C:1", shape: box, at: [-100, 0, 1000] }]);
  expect(matchParts(old, now)).toEqual({ ...nothing, unsure: [{ old: ["Line/Sensor A:1"], new: ["Line/Sensor B:1", "Line/Sensor C:1"] }] });
  // One is nearer, so there is nothing to guess.
  const nearer = listOf([...conveyor, { path: "Line/Sensor B:1", shape: box, at: [60, 0, 1000] }, { path: "Line/Sensor C:1", shape: box, at: [-100, 0, 1000] }]);
  expect(matchParts(old, nearer)).toMatchObject({ parts: [{ old: "Line/Sensor A:1", new: "Line/Sensor B:1" }], added: { parts: ["Line/Sensor C:1"] }, unsure: [] });
});

test("two parts of one shape in one place are told apart by their names or their measures, else they are unsure", () => {
  const box = block([50, 60, 70]);
  const sensor = (name: string, shape = box): Placed => ({ path: `Line/${name}:1`, shape, at: [0, 0, 1000] });
  const list = (...sensors: Placed[]) => listOf([...conveyor, ...sensors]);
  const [a, b, c] = ["A", "B", "C"].map((name) => `Line/Sensor ${name}:1`);
  expect(matchParts(list(sensor("Sensor A")), list(sensor("Sensor B"), sensor("Sensor C")))).toEqual({ ...nothing, unsure: [{ old: [a], new: [b, c] }] });
  expect(matchParts(list(sensor("Sensor B"), sensor("Sensor C")), list(sensor("Sensor A")))).toEqual({ ...nothing, unsure: [{ old: [b, c], new: [a] }] });
  expect(matchParts(list(sensor("Sensor A")), list(sensor("Sensor A"), sensor("Sensor C")))).toEqual({ ...nothing, added: { parts: [c], assemblies: [] } });
  const other = list(sensor("Sensor B", bigger(box, 0.002)), sensor("Sensor C"));
  expect(matchParts(list(sensor("Sensor A")), other)).toEqual({ ...nothing, parts: [{ old: a, new: c, renamed: true }], added: { parts: [b], assemblies: [] } });
});

test("a part with more equally good answers than it remembers is unsure too", () => {
  const box = block([50, 60, 70]);
  const round = (at: number): Point => [100 * Math.cos(at / 10), 100 * Math.sin(at / 10), 1000];
  const copies = Array.from({ length: 40 }, (_, at): Placed => ({ path: `Line/Sensor B:${at + 1}`, shape: box, at: round(at) }));
  const old = listOf([...conveyor, { path: "Line/Sensor A:1", shape: box, at: [0, 0, 1000] }]);
  const now = listOf([...conveyor, ...copies, { path: "Line/Sensor C:1", shape: box, at: round(50) }]);
  expect(matchParts(old, now)).toMatchObject({ parts: [], unsure: [{ old: ["Line/Sensor A:1"], new: expect.arrayContaining(["Line/Sensor C:1"]) }] });
});

/** A cable tray: a channel as long as it is, a lid and two brackets. */
const tray = (name: string, long: number, holder = "Line"): Placed[] => [
  { path: `${holder}/${name}/Channel L${long}:1`, shape: block([long, 100, 60]), at: [long / 2, 400, 700] },
  { path: `${holder}/${name}/Lid L${long}:1`, shape: block([long, 104, 3]), at: [long / 2, 400, 732] },
  ...[100, 700].map((x, at): Placed => ({ path: `${holder}/${name}/Bracket:${at + 1}`, shape: leg, at: [x, 400, 360] })),
];

test("a sub-assembly with another size in its name is the same one, and so are the parts in it", () => {
  const match = matchParts(listOf([...conveyor, ...tray("Cable Tray L900:1", 900)]), listOf([...conveyor, ...tray("Cable Tray L1000:1", 1000)]));
  expect(match).toMatchObject({ removed: none, added: none, assemblies: [{ old: "Line/Cable Tray L900:1", new: "Line/Cable Tray L1000:1", renamed: true }] });
  expect(match.parts).toMatchObject([
    { old: "Line/Cable Tray L900:1/Channel L900:1", new: "Line/Cable Tray L1000:1/Channel L1000:1", renamed: true, reshaped: { mirrored: false } },
    { old: "Line/Cable Tray L900:1/Lid L900:1", new: "Line/Cable Tray L1000:1/Lid L1000:1", renamed: true, reshaped: { mirrored: false } },
  ]);
});

test("a sub-assembly with other parts in the place of an old one is swapped, not removed and added", () => {
  const gripper = (name: string, body: Point): Placed[] => [
    { path: `Line/${name}/${name} Body:1`, shape: block(body), at: [0, 0, 1000] },
    { path: `Line/${name}/${name} Finger:1`, shape: block([10, 20, body[2] / 2]), at: [0, 30, 1000] },
  ];
  const match = matchParts(listOf([...conveyor, ...gripper("Vacuum Cup", [100, 90, 80])]), listOf([...conveyor, ...gripper("Jaw Set", [110, 90, 70])]));
  expect(match.assemblies).toEqual([{ old: "Line/Vacuum Cup", new: "Line/Jaw Set", renamed: true, swapped: true }]);
  expect(match).toMatchObject({ removed: { assemblies: [] }, added: { assemblies: [] } });
});

test("a sub-assembly put into a new one is regrouped, and its parts are found under it", () => {
  const wrapped = conveyor.map((part) => ({ ...part, path: part.path.replace("Line/Rollers:1", "Line/Conveying:1/Rollers:1") }));
  expect(matchParts(before, listOf(wrapped))).toEqual({
    ...nothing,
    assemblies: [{ old: "Line/Rollers:1", new: "Line/Conveying:1/Rollers:1", regrouped: true }],
    added: { parts: [], assemblies: ["Line/Conveying:1"] },
  });
  // The other way round, the one that is gone is the one that only held it.
  expect(matchParts(listOf(wrapped), before)).toMatchObject({ parts: [], assemblies: [{ new: "Line/Rollers:1", regrouped: true }], removed: { assemblies: ["Line/Conveying:1"] } });
});

test("the order of the parts in the files changes nothing", () => {
  const now = revised({ "Leg:3": { at: [30, 150, 300] }, "Rail:2": { shape: block([950, 30, 30]) }, "Roller:4": { path: "Line/Roller 50:1" } }, tray("Cable Tray L900:1", 900));
  const turnedRound = ({ shapes, parts, ...list }: PartList): PartList => ({ ...list, shapes: Object.fromEntries(Object.entries(shapes).reverse()), parts: parts.toReversed() });
  const match = matchParts(before, now);
  expect(match.parts.length).toBeGreaterThan(0);
  expect(matchParts(turnedRound(before), turnedRound(now))).toEqual(match);
});

// Comparing each of these with every other one, over and over, takes many minutes. It takes about a second here, so a slow computer has enough.
test("six thousand nameless screws beside each other that all moved are matched quickly", { timeout: 60_000 }, () => {
  const many = (first: number, move: (at: number) => number) =>
    listOf(Array.from({ length: 6000 }, (_, at): Placed => ({ path: `Line/${first + at}`, shape: screw, at: [(at % 80) * 100 + move(at), Math.floor(at / 80) * 100, 0] })));
  // Each one went its own way, by up to 49 mm, so it is still nearest to itself.
  const match = matchParts(many(1, () => 0), many(10_001, (at) => 5 + ((at * 7) % 45)));
  expect(match).toMatchObject({ removed: none, added: none, unsure: [] });
  expect(match.parts).toHaveLength(6000);
  expect(match.parts.filter((pair) => +pair.new.slice(5) !== +pair.old.slice(5) + 10_000)).toEqual([]);
});
