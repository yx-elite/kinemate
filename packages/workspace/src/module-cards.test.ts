import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { DEFAULT_SETTINGS, mergeProposal, Proposal } from "@kinemate/schema";
import { expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { publishModel } from "./cache.ts";
import { createWorkspace } from "./create-workspace.ts";
import { listModules } from "./list-modules.ts";
import { takeLock } from "./lock/take-lock.ts";
import { moduleCards } from "./module-cards.ts";
import { changeCycleList, saveMotion } from "./motion.ts";
import { modulePaths } from "./paths.ts";
import { importStep } from "./revisions.ts";
import { finishedModel, stepText, tempFolder, useTempHome } from "./test-helpers.ts";
import { saveVersion } from "./versions.ts";

useTempHome();

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
/** A motion whose one step takes `time` seconds. */
const cycleOf = (time: number) => {
  const motion = mergeProposal(null, "p001", proposal);
  return { ...motion, steps: [{ ...motion.steps[0], time, start: { first: true as const } }] };
};

it("a card says how many parts a module has, how long its cycle takes and its newest version", async () => {
  const workspace = await createWorkspace(await tempFolder("cards"), "Line");
  const { id } = await addModule(workspace.path, "Infeed");
  const card = async () => (await moduleCards(workspace, (await listModules(workspace.path)).modules, { settings: DEFAULT_SETTINGS }))[0];
  expect(await card()).toMatchObject({ name: "Infeed", parts: null, cycle: null, version: null, openedAt: null });

  const held = await takeLock(workspace.path, id);
  const { revision } = await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) });
  // Imported, not processed yet: nobody knows its parts.
  expect(await card()).toMatchObject({ revision: "rev01", parts: null });

  await publishModel(held, "rev01", await finishedModel(revision.sha256));
  await saveMotion(held, cycleOf(2.5));
  await saveVersion(held);
  expect(await card()).toMatchObject({ parts: 1, cycle: 2.5, cycles: 1, version: "v001" });

  // The cycle follows the file, also after it was read once.
  await saveMotion(held, cycleOf(12));
  expect(await card()).toMatchObject({ cycle: 12 });
  // With an empty cycle in front, the time is that of the first one with steps.
  await changeCycleList(held, [{ change: "add", cycle: { id: "c2", steps: [] }, at: 0 }]);
  expect(await card()).toMatchObject({ cycle: 12, cycles: 2 });
  // A file that can't be read hides one number, never the module.
  await writeFile(modulePaths(workspace.path, id).motion, "{ broken");
  expect(await card()).toMatchObject({ name: "Infeed", parts: 1, cycle: null, version: "v001" });
});
