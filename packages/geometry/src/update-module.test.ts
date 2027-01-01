import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, MotionFile } from "@kinemate/schema";
import { changeLook, currentRevision, type HeldLock, importStep, listVersions, ModelNotReadyError, modulePaths, publishCache, readMotion, readPlacement, readRevision, savePlacement, saveProposal, takeLock, updateRevision } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Point } from "./part-tree.ts";
import { block, listOf, type Placed } from "./test-parts.ts";
import { compareRevisions, previewUpdate, updateModule } from "./update-module.ts";

let root: string;
let held: HeldLock;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "km-update-"));
  process.env.KINEMATE_HOME = path.join(root, "home");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  held = await takeLock(root, "infeed");
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Imports a STEP file from `program`, processed into a lift that is drawn `up` mm up, on a base. */
async function revision(program: string, lift: number, processed = true): Promise<void> {
  const text = `ISO-10303-21;\nHEADER;\nFILE_NAME('a.stp','2026',(''),(''),'pre','${program}','');\nENDSEC;\nDATA;\n/* ${lift} */\nENDSEC;\nEND-ISO-10303-21;\n`;
  const { revision: made } = await importStep(held, { name: "a.stp", body: Readable.from([Buffer.from(text)]) }, undefined, { waits: true });
  const parts: Placed[] = [
    { path: "Unit/Base:1", shape: block([400, 20, 300]), at: [0, 0, 0] },
    { path: "Unit/Post:1", shape: block([30, 600, 40]), at: [0, 310, 100] },
    { path: "Unit/Table:1", shape: block([200, 10, 150]), at: [0, 100 + lift, 0] as Point },
  ];
  if (processed) await publishCache(held, made.id, "parts", { ...listOf(parts), format: 1, sha256: made.sha256, recipe: CACHE_RECIPE, units: "mm", skipped: [] });
}
const motion = MotionFile.parse({
  format: 1,
  belts: [],
  groups: [{ id: "lift", name: "Lift", kind: "slide", parts: ["Unit/Table:1"], axis: [0, 1, 0], travel: 100, modelledAt: 0, evidence: "Drawn so.", sure: "high" }],
  stations: [],
  steps: [],
});

test("shows what an update would do and changes nothing, then does just that, with the answers", async () => {
  await revision("Autodesk Inventor 2025", 0);
  await updateRevision(held, "rev01", (machine) => ({ ...machine, motion }));
  // Another design program draws with Z up. This machine still stands as it did.
  await revision("CATIA V5", 40);
  const { machine, questions, draft } = await previewUpdate(root, "infeed", "rev02");
  expect(draft).toBe(false);
  expect(questions).toMatchObject([{ id: "place:lift", suggested: "same", places: [{ from: 0, to: 40 }] }]);
  expect(machine).toMatchObject({ motion: { groups: [{ modelledAt: 40, startsAt: 0 }], toCheck: questions }, placement: { up: "y" } });
  expect(await currentRevision(root, "infeed")).toBe("rev01");
  expect(await readMotion(root, "infeed")).toEqual(motion);

  // A change made since the preview is in it.
  await savePlacement(held, { format: 1, up: "y", floor: -10 });
  expect(await updateModule(held, "rev02", { "place:lift": "moved" })).toMatchObject({ kind: "saved", version: { revision: "rev01", note: "Before rev02" } });
  expect(await currentRevision(root, "infeed")).toBe("rev02");
  expect(await readMotion(root, "infeed")).toEqual(motion);
  expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y", floor: -10 });
});

test("compares any two files with no question, whichever the module is on, and the machine stands as it does in the module", async () => {
  await revision("Autodesk Inventor 2025", 0);
  await updateRevision(held, "rev01", (machine) => ({ ...machine, motion }));
  await revision("CATIA V5", 40);
  const lifted = { changes: [{ kind: "moved", old: ["Unit/Table:1"], new: ["Unit/Table:1"], by: [0, 40, 0] }], counts: { moved: 1, same: 2 }, placement: { up: "y", front: "+z" } };
  expect(await compareRevisions(root, "infeed", "rev01", "rev02")).toMatchObject(lifted);
  await updateModule(held, "rev02");
  await savePlacement(held, { format: 1, up: "y", front: "+x" });
  expect(await compareRevisions(root, "infeed", "rev01", "rev02")).toMatchObject({ ...lifted, placement: { up: "y", front: "+x" } });
  expect(await compareRevisions(root, "infeed", "rev02", "rev01")).toMatchObject({ changes: [{ kind: "moved", by: [0, -40, 0] }] });
  await expect(compareRevisions(root, "infeed", "rev01", "rev03")).rejects.toThrow();
});

test("says what each file's parts are made of, so the view can look through glass", async () => {
  await revision("Autodesk Inventor 2025", 0);
  const glass = { byPart: { "Unit/Table:1": { finish: "glass" as const } } };
  await updateRevision(held, "rev01", (machine) => machine);
  await changeLook(held, (look) => ({ ...look, materials: glass }));
  await revision("CATIA V5", 40);
  const materials = { from: glass, to: glass };
  expect(await previewUpdate(root, "infeed", "rev02")).toMatchObject({ materials });
  expect(await compareRevisions(root, "infeed", "rev01", "rev02")).toMatchObject({ materials });
  expect(await compareRevisions(root, "infeed", "rev02", "rev01")).toMatchObject({ materials });
});

test("says when a draft waits, which an update ends", async () => {
  await revision("Autodesk Inventor 2025", 0);
  await revision("Autodesk Inventor 2025", 40);
  await saveProposal(held, { format: 1, revision: "rev01", sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-26T10:00:00.000Z", madeBy: held.lock.builder, run: { adapter: "claude-code", usd: 0.3, usdExact: false, seconds: 5 }, hint: "", proposal: { belts: [], groups: [], stations: [], cycle: [] }, questions: [] });
  expect(await previewUpdate(root, "infeed", "rev02")).toMatchObject({ draft: true, machine: { motion: null } });
  await updateModule(held, "rev02");
  await revision("Autodesk Inventor 2025", 60);
  expect((await previewUpdate(root, "infeed", "rev03")).draft).toBe(false);
});

test("waits until the new file is processed", async () => {
  await revision("Autodesk Inventor 2025", 0);
  await revision("Autodesk Inventor 2025", 40, false);
  await expect(previewUpdate(root, "infeed", "rev02")).rejects.toBeInstanceOf(ModelNotReadyError);
  await expect(updateModule(held, "rev02")).rejects.toBeInstanceOf(ModelNotReadyError);
  expect(await listVersions(root, "infeed")).toEqual([]);
});

test("cached match recomputes when parts.json is republished on disk even with the same sha256", async () => {
  await revision("Autodesk Inventor 2025", 0);
  await updateRevision(held, "rev01", (machine) => ({ ...machine, motion }));
  await revision("Autodesk Inventor 2025", 40);
  expect((await previewUpdate(root, "infeed", "rev02")).machine.motion?.groups[0].parts).toEqual(["Unit/Table:1"]);

  // Republish rev02 parts.json with the same sha256, renaming the moved part so a stale match would keep the old path.
  const rev02 = (await readRevision(root, "infeed", "rev02"))!;
  const updatedParts: Placed[] = [
    { path: "Unit/Base:1", shape: block([400, 20, 300]), at: [0, 0, 0] },
    { path: "Unit/Post:1", shape: block([30, 600, 40]), at: [0, 310, 100] },
    { path: "Unit/Plate:1", shape: block([200, 10, 150]), at: [0, 140, 0] as Point },
  ];
  await publishCache(held, "rev02", "parts", { ...listOf(updatedParts), format: 1, sha256: rev02.sha256, recipe: CACHE_RECIPE, units: "mm", skipped: [] });
  expect((await previewUpdate(root, "infeed", "rev02")).machine.motion?.groups[0].parts).toEqual(["Unit/Plate:1"]);
});
