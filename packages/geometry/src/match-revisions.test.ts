import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { MotionFile, newPaths, PartsFile, PartsMatch } from "@kinemate/schema";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findPython } from "./find-worker.ts";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { runJob } from "./run-job.ts";
import { playing } from "./test-parts.ts";

// Both revisions of the test cell, built from code, read by the real worker and matched, and a whole cycle
// of the first one carried over. The truth files say what moves in it and what the designer changed: see
// cell.py and cell_rev02.py in packages/test-machines.
type Truth = {
  name: string;
  of: string;
  parts: Record<string, string | null>;
  assemblies: Record<string, string>;
  added: string[];
  moved: Record<string, { by: number[]; turned: boolean }>;
  reshaped: string[];
  renamed: string[];
  regrouped: string[];
};

type CellTruth = {
  belts: { id: string; name: string; surface: number; parts: string[] }[];
  groups: Record<string, string[]>;
  motions: { group: string; name: string; type: "linear" | "rotary"; axis: string; origin?: Point; stroke?: number; angle?: number; modelledAt?: number; on?: string; freeTravel?: number; drive?: { at: Point } }[];
  carried: { group: string; heldBy: string | null }[];
  places: { name: string; at: Point }[];
};

let folder: string;
let truth: Truth;
let cell: CellTruth;
let [older, newer]: PartsFile[] = [];
let match: PartsMatch;

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "km-match-"));
  [older, newer] = [await partsOf("cell"), await partsOf("cell-rev02")];
  [cell, truth] = await Promise.all(["test-cell", "test-cell-rev02"].map(async (name) => JSON.parse(await readFile(path.join(folder, `${name}.truth.json`), "utf8")))) as [CellTruth, Truth];
  match = matchParts(older, newer);
}, 120_000);
afterAll(() => rm(folder, { recursive: true, force: true }));

/** The part list of a test machine, as the helper makes it. */
async function partsOf(machine: string): Promise<PartsFile> {
  const build = ["-c", "from kinemate_test_machines import main; main()", machine, "--out", folder];
  const made = await runProgram(await findPython(), build, { env: { ...process.env, PYTHONUTF8: "1" }, timeoutMs: 60_000 });
  expect(made).toMatchObject({ code: 0 });
  const job = path.join(folder, machine);
  await mkdir(job);
  const step = path.join(folder, `test-${machine}.step`);
  const request = { format: 1, job: "process", step, sha256: "0".repeat(64), recipe: 1, out: job, reopen: path.join(job, "reopen.xbf") } as const;
  expect(await runJob(request, { folder: job })).toMatchObject({ state: "done" });
  return PartsFile.parse(JSON.parse(await readFile(path.join(job, "parts.json"), "utf8")));
}

const before = (under: string) => `${truth.of}/${under}`;
const after = (under: string) => `${truth.name}/${under}`;

test("every part and sub-assembly of the first revision is found in the second, or known to be gone", () => {
  const find = newPaths(match);
  expect(find(truth.of)).toBe(truth.name);
  for (const [old, now] of Object.entries({ ...truth.parts, ...truth.assemblies })) expect([old, find(before(old))]).toEqual([old, now && after(now)]);
  const gone = Object.keys(truth.parts).filter((old) => !truth.parts[old]);
  expect(match).toMatchObject({ removed: { parts: gone.map(before), assemblies: [] }, added: { parts: truth.added.map(after), assemblies: [] }, unsure: [] });
});

test("only what the designer changed is said to have changed, and how", () => {
  const said = (what: "moved" | "reshaped" | "renamed" | "regrouped") => match.parts.filter((pair) => pair[what]).map((pair) => pair.old).sort();
  const isPart = (old: string) => old in truth.parts;
  expect(match.shift).toEqual([0, 0, 0]);
  expect(said("reshaped")).toEqual(truth.reshaped.map(before).sort());
  expect(said("renamed")).toEqual(truth.renamed.filter(isPart).map(before).sort());
  expect(said("regrouped")).toEqual(truth.regrouped.map(before).sort());
  expect(match.assemblies.filter((pair) => pair.renamed).map((pair) => pair.old)).toEqual([truth.of, ...truth.renamed.filter((old) => !isPart(old)).map(before)]);
  expect(match.assemblies.filter((pair) => pair.regrouped ?? pair.swapped)).toEqual([]);
  const moved = match.parts.flatMap((pair) => (pair.moved ? [[pair.old, pair.moved]] : []));
  expect(Object.fromEntries(moved)).toEqual(Object.fromEntries(Object.entries(truth.moved).map(([old, how]) => [before(old), how])));
});

test("the answer fits its shape", () => {
  expect(PartsMatch.parse(match)).toEqual(match);
});

/** The first revision's motion, from its truth file: it takes the cap from the nest, presses it on the housing, turns the table, and pushes the housing out onto the belt. */
function cellMotion(): MotionFile {
  const id = (name: string) => name.toLowerCase();
  const known = (name: string, parts: string[]) => ({ name, parts: parts.map(before), evidence: "From the truth file", sure: "high" });
  const way = (axis: string) => ["X", "Y", "Z"].map((letter) => (axis.endsWith(letter) ? (axis.startsWith("-") ? -1 : 1) : 0));
  const [belt] = cell.belts;
  let last = "";
  const step = (what: object, start?: object) => {
    const made = { id: `s${steps.length + 1}`, start: start ?? (last ? { after: last } : { first: true }), time: 1, by: "you", ...what };
    steps.push(made);
    last = made.id;
  };
  const steps: object[] = [];
  const move = (group: string, to: number, start?: object) => step({ do: "move", group, to, profile: "smooth" }, start);
  const pass = (thing: string, to: string) => step({ do: "pass", thing, to, time: 0.1 });
  const jaws = (to: number) => { move("jaw1", to); move("jaw2", to, { with: last }); };
  move("carriage", 0); move("lift", 0); jaws(6); pass("cap", "lift"); move("lift", 100); move("carriage", 300); move("lift", 0); pass("cap", "housing1"); jaws(0); move("lift", 100);
  move("clamp", 0); move("table", 90); move("pusher", 80); pass("housing1", belt!.id); move("pusher", 0); move("outfeedlift", 0); step({ do: "run", belt: belt!.id }); move("clamp", 90);
  return MotionFile.parse({
    format: 1,
    belts: [{ ...known(belt!.name, belt!.parts), id: belt!.id, direction: [0, -1, 0], surface: belt!.surface, speed: 100, on: "outfeedlift" }],
    groups: [
      ...cell.motions.map((of) => ({
        ...known(of.name, cell.groups[of.group]!),
        id: id(of.group),
        axis: way(of.axis),
        modelledAt: of.modelledAt ?? 0,
        travel: of.stroke ?? of.angle ?? 360,
        ...(of.type === "linear" ? { kind: "slide" } : { kind: "turn", origin: of.origin ?? of.drive!.at }),
        ...(of.on && { on: id(of.on) }),
        ...(of.freeTravel && { carries: { from: of.freeTravel, way: "pushes" } }),
        ...(of.drive && { spins: true, drivenBy: { belt: belt!.id, diameter: 30 } }),
      })),
      ...cell.carried.map(({ group, heldBy }) => ({ ...known(group, cell.groups[group]!), id: group, kind: "carried", ...(heldBy && { on: heldBy }) })),
    ],
    stations: cell.places,
    steps,
  });
}

test("a cycle of the first revision plays on the second just as it did, and asks only what the truth can't say", () => {
  const motion = cellMotion();
  const { machine, questions, changes } = keepWork({ match, before: older!, after: newer!, up: "z" }, { motion, look: { format: 1 }, placement: { format: 1 } });
  // The lift's plate and the beam the carriage runs along have a new size. The clamp is drawn open now.
  expect(questions).toMatchObject([
    { asks: "travel", things: ["lift"], travel: 100, suggested: 100, parts: [{ old: before("Gantry (SUB):1/Z Lift (SUB):1/Lift Plate:1") }] },
    { asks: "travel", things: ["carriage"], travel: 300, suggested: 300, parts: [{ new: after("Gantry (SUB):1/Gantry Beam 900:1") }] },
    { asks: "place", suggested: "same", places: [{ thing: "clamp", travel: 90, from: 90, to: 0 }] },
    // The cap stands 30 mm further out in its nest, past where the carriage starts.
    { asks: "reach", does: "takes", things: ["lift"], thing: "cap", passes: ["s5"], steps: [], off: [-30, 0, 0] },
  ]);
  const now = MotionFile.parse(machine.motion);
  expect(now.steps).toEqual(motion.steps);
  expect(now.toCheck).toEqual(questions);

  const [was, is] = [playing(motion, older!), playing(now, newer!)];
  const centers = [older!, newer!].map(({ parts }) => new Map(parts.map((part) => [part.path, part.center])));
  for (const [old, path] of Object.entries(truth.parts)) {
    // The gripper still goes where the cap was.
    if (path === null || old.startsWith("Cap")) continue;
    const by = truth.moved[old]?.turned ? [0, 0, 0] : [0, 1, 2].map((axis) => centers[1]!.get(after(path))![axis]! - centers[0]!.get(before(old))![axis]!);
    for (let t = 0; t <= 20; t += 0.5) {
      const [place, wanted] = [is(after(path), t), was(before(old), t).map((value, axis) => value + by[axis]!)];
      expect(Math.hypot(...place.map((value, axis) => value - wanted[axis]!)), `${old} at ${t} s`).toBeLessThan(0.02);
    }
  }
  expect(changes.map(({ kind, new: paths, old }) => [kind, ...(paths.length > 0 ? paths : old)])).toEqual([
    ["removed", before("Outfeed Lift (SUB):1/Carriage Bracket:1")],
    ["added", after("Part Sensor M12:1")],
    ["moved", after("Cap 28:1"), after("Infeed Nest:1")],
    ["regrouped", after("Gantry (SUB):1/Z Lift (SUB):1/Gripper Jaw 30:1"), after("Gantry (SUB):1/Z Lift (SUB):1/Gripper Jaw 30:2")],
    ["renamed", after("Rear Guard (SUB):1")],
  ]);
});
