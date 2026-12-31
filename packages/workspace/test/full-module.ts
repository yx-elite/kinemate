import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { CACHE_RECIPE, Proposal } from "@kinemate/schema";
import { acceptProposal, addModule, changeLook, importStep, publishCache, publishModel, recordEvent, releaseLock, savePlacement, saveProposal, saveVersion, showRevision, takeLock } from "../src/index.ts";
import { finishedModel, partsFile, stepText } from "../src/test-helpers.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);

/** Adds a module with one of every file a module can have, and nobody builds it. Gives its id. */
export async function addFullModule(root: string, name: string): Promise<string> {
  const { id } = await addModule(root, name);
  const held = await takeLock(root, id);
  const by = held.lock.builder;
  await recordEvent(root, id, { kind: "build", by });
  const file = (seed: string) => ({ name: `${seed}.step`, body: Readable.from([stepText(seed)]) });
  const { sha256 } = (await importStep(held, file("a"))).revision;
  await publishCache(held, "rev01", "parts", partsFile(sha256, 2));
  await publishCache(held, "rev01", "tree", { format: 1, sha256, recipe: CACHE_RECIPE, scannedAt: new Date().toISOString(), nodes: [{ path: "Top", name: "Top", parent: null, design: "#1", kind: "part" }] });
  await publishModel(held, "rev01", await finishedModel(sha256));
  const made = { format: 1 as const, revision: "rev01", sha256, recipe: CACHE_RECIPE, madeAt: new Date().toISOString(), madeBy: by, hint: "", questions: [] };
  await saveProposal(held, { ...made, run: { adapter: "claude-code" as const, model: "a-model", usd: 0.3, usdExact: false, seconds: 50 }, proposal });
  await acceptProposal(held, "p001");
  await changeLook(held, (look) => ({ ...look, views: [{ id: "v1", name: "Front", position: [1, 2, 3], target: [0, 0, 0] }] }));
  await savePlacement(held, { format: 1, up: "y" });
  await saveVersion(held, "Before the gripper change");
  await importStep(held, file("b"));
  await showRevision(held, "rev01");
  // Something no version keeps yet.
  await changeLook(held, (look) => ({ ...look, quality: { preset: "high" } }));
  await releaseLock(held);
  return id;
}
