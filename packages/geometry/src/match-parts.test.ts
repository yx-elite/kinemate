import { expect, test } from "vitest";
import { matchParts } from "./match-parts.ts";
import type { PartList, Point } from "./part-tree.ts";
import { bar, block, listOf, type Placed } from "./test-parts.ts";

/** `shape` with every measure this share bigger, as a small hole or chamfer changes them. */
const bigger = (shape: Placed["shape"], share: number) => ({ ...shape, volume: shape.volume * (1 + share) });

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

test("what someone said of an unsure part or sub-assembly counts, also for all that is in it", () => {
  const [box, lid] = [block([50, 60, 70], { name: "Box" }), block([50, 60, 5], { name: "Lid" })];
  const unit = (name: string, x: number): Placed[] => [{ path: `Line/${name}:1/Box:1`, shape: box, at: [x, 0, 1000] }, { path: `Line/${name}:1/Lid:1`, shape: lid, at: [x, 0, 1040] }];
  const [old, now] = [listOf([...conveyor, ...unit("Unit A", 0)]), listOf([...conveyor, ...unit("Unit B", 100), ...unit("Unit C", -100)])];
  const [a, b, c] = ["A", "B", "C"].map((name) => `Line/Unit ${name}:1`) as [string, string, string];
  expect(matchParts(old, now).unsure).toEqual([{ old: [a], new: [b, c] }]);
  const by = { by: [-100, 0, 0], turned: false };
  expect(matchParts(old, now, [[a, c]])).toEqual({
    ...nothing,
    parts: [{ old: `${a}/Box:1`, new: `${c}/Box:1`, moved: by }, { old: `${a}/Lid:1`, new: `${c}/Lid:1`, moved: by }],
    assemblies: [{ old: a, new: c, renamed: true }],
    added: { parts: [`${b}/Box:1`, `${b}/Lid:1`], assemblies: [b] },
  });
  expect(matchParts(old, now, [[a, null]])).toMatchObject({ parts: [], unsure: [], removed: { parts: [`${a}/Box:1`, `${a}/Lid:1`], assemblies: [a] }, added: { assemblies: [b, c] } });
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

test("of two parts that now lie in each other's place, each is paired with the one that has its name", () => {
  // A long chute with a cover on it, cut short where the cover was, under a shorter cover.
  const chute = (parts: [name: string, sides: Point, at: Point][]) => parts.map(([name, sides, at]): Placed => ({ path: `Line/Chute Unit:1/${name}:1`, shape: block(sides, { name }), at }));
  const post: [string, Point, Point] = ["Post", [40, 40, 300], [0, 0, 150]];
  const old = chute([post, ["Chute 84x57 L330", [330, 84, 250], [-165, 0, 400]], ["Chute Cover 87x225", [225, 88, 160], [-170, 0, 420]]]);
  const now = chute([post, ["Chute Stub 84x57 L185", [185, 84, 152], [-237, 0, 450]], ["Chute Stub Cover 84x115", [115, 84, 81], [-225, 0, 460]]]);
  const match = matchParts(listOf(old), listOf(now));
  const last = (path: string) => path.split("/").at(-1);
  expect(match.parts.map((pair) => [last(pair.old), last(pair.new)])).toEqual([["Chute 84x57 L330:1", "Chute Stub 84x57 L185:1"], ["Chute Cover 87x225:1", "Chute Stub Cover 84x115:1"]]);
});

test("a screw that is gone is never one of a new unit somewhere else, and another part may be", () => {
  const at = (path: string, shape: Placed["shape"], x: number): Placed => ({ path: `Line/${path}`, shape, at: [x, 600, 300] });
  const [nut, lamp] = [bar(5, 6, { name: "Nut M6", fastener: "sure" }), block([60, 40, 30], { name: "Lamp" })];
  const old = [...conveyor, at("Guard:1/Pane:1", block([5, 300, 300]), 0), at("Guard:1/Nut M6:1", nut, 20), at("Guard:1/Lamp:1", lamp, 50)];
  const now = [...conveyor, at("Cabinet:1/Door:1", block([400, 20, 700]), 300), at("Cabinet:1/Nut M6:1", nut, 380), at("Cabinet:1/Lamp:1", lamp, 330)];
  const match = matchParts(listOf(old), listOf(now));
  expect(match.parts.map((pair) => pair.old)).toEqual(["Line/Guard:1/Lamp:1"]);
  expect(match.removed.parts).toContain("Line/Guard:1/Nut M6:1");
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
