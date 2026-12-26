import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { newPaths, PartsFile, PartsMatch } from "@kinemate/schema";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findPython } from "./find-worker.ts";
import { matchParts } from "./match-parts.ts";
import { runJob } from "./run-job.ts";

// Both revisions of the test cell, built from code, read by the real worker and matched. The truth
// file says what the designer changed: see cell_rev02.py in packages/test-machines.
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

let folder: string;
let truth: Truth;
let match: PartsMatch;

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "km-match-"));
  const [older, newer] = [await partsOf("cell"), await partsOf("cell-rev02")];
  truth = JSON.parse(await readFile(path.join(folder, "test-cell-rev02.truth.json"), "utf8"));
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
