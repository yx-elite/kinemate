import { chmod, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { placesToBuild } from "./build-places.ts";
import { createWorkspace } from "./create-workspace.ts";

beforeEach(async () => {
  process.env.KINEMATE_HOME = await mkdtemp(path.join(os.tmpdir(), "km-home-"));
});

it("lists the workspaces you can add a module to, with the names that are taken there", async () => {
  const parent = await mkdtemp(path.join(os.tmpdir(), "km-places-"));
  const line = await createWorkspace(parent, "Line A");
  const other = await createWorkspace(parent, "Line B");
  await addModule(line.path, "Infeed");
  expect(await placesToBuild()).toMatchObject([
    { id: other.id, name: "Line B", taken: [] },
    { id: line.id, name: "Line A", taken: ["infeed"] },
  ]);
  // Windows keeps who may write elsewhere.
  if (process.platform === "win32") return;
  await chmod(other.path, 0o500);
  expect((await placesToBuild()).map(({ name }) => name)).toEqual(["Line A"]);
  await chmod(other.path, 0o700);
});
