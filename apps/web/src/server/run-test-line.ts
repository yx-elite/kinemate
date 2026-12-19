import path from "node:path";
import { Readable } from "node:stream";
import { writeTwoPartMachine } from "@kinemate/ai/testing";
import { addModule, createWorkspace, type HeldLock, importStep, modulePaths, takeLock } from "@kinemate/workspace";
import { vi } from "vitest";

/**
 * For tests of AI runs, in `scratch`, an empty folder of the test's own: Kinemate's home, and a
 * workspace "Line A" whose module Infeed this window builds, with a part list of two parts. `root` is
 * the workspace's folder and `workspace` its id. `vi.unstubAllEnvs()` puts the home back.
 */
export async function makeLine(scratch: string): Promise<{ root: string; workspace: string; held: HeldLock }> {
  vi.stubEnv("KINEMATE_HOME", path.join(scratch, "home"));
  const made = await createWorkspace(scratch, "Line A");
  await addModule(made.path, "Infeed");
  const held = await takeLock(made.path, "infeed");
  const { revision } = await importStep(held, { name: "unit.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\nEND-ISO-10303-21;\r\n")]) });
  await writeTwoPartMachine(modulePaths(made.path, "infeed").revisionCache(revision.id));
  return { root: made.path, workspace: made.id, held };
}
