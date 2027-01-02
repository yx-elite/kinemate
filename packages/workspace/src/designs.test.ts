import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { listDesigns } from "./designs.ts";
import { modulePaths } from "./paths.ts";
import { addRecent } from "./recent.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();

it("lists the designs of every workspace, the one opened last first, and no other module", async () => {
  const parent = await tempFolder("designs");
  const begin = async (root: string, name: string) => {
    const { id } = await addModule(root, name);
    await mkdir(modulePaths(root, id).make, { recursive: true });
    await writeFile(path.join(modulePaths(root, id).make, "make.json"), "{}");
    return id;
  };
  const [line, other] = [await createWorkspace(parent, "Line A"), await createWorkspace(parent, "Line B")];
  const press = await begin(line.path, "Press");
  await addModule(line.path, "From a file");
  const arm = await begin(other.path, "Press");
  await addRecent(other.id, other.path, arm);
  await addRecent(line.id, line.path, press);
  expect(await listDesigns()).toMatchObject([
    { workspace: { id: line.id, name: "Line A", path: line.path }, module: { name: "Press" } },
    { workspace: { id: other.id, name: "Line B" }, module: { name: "Press" } },
  ]);
  // A drive that is gone hides its own designs, and no others.
  await rm(line.path, { recursive: true });
  expect((await listDesigns()).map(({ workspace }) => workspace.name)).toEqual(["Line B"]);
});
