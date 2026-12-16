import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { NotAWorkspaceError, WorkspaceNotFoundError } from "./errors.ts";
import { openWorkspace, openWorkspaceById } from "./open-workspace.ts";
import { listRecent } from "./recent.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("parent");
});

describe("openWorkspace", () => {
  it("fails with NotAWorkspaceError for a folder without workspace.json", async () => {
    const plain = path.join(parent, "Plain folder");
    await mkdir(plain);
    await expect(openWorkspace(plain)).rejects.toBeInstanceOf(NotAWorkspaceError);
    await expect(openWorkspace(path.join(parent, "missing"))).rejects.toBeInstanceOf(NotAWorkspaceError);
  });

  it("gives back the workspace with its modules, sorted by name", async () => {
    const created = await createWorkspace(parent, "Line A");
    for (const name of ["Module 10", "Infeed", "Module 2", "Gripper"]) await addModule(created.path, name);

    const opened = await openWorkspace(`${created.path}${path.sep}`);
    expect(opened).toMatchObject({ id: created.id, name: "Line A", path: created.path, broken: [] });
    expect(opened.modules.map((module) => module.name)).toEqual(["Gripper", "Infeed", "Module 2", "Module 10"]);
  });

  it("skips and reports a module.json that can't be read", async () => {
    const created = await createWorkspace(parent, "Line A");
    await addModule(created.path, "Infeed");
    await mkdir(path.join(created.path, "modules", "broken"));
    await writeFile(path.join(created.path, "modules", "broken", "module.json"), "{ not json");
    await mkdir(path.join(created.path, "modules", "empty"));

    const opened = await openWorkspace(created.path);
    expect(opened.modules).toEqual([{ id: "infeed", name: "Infeed", latestRevision: null, updatedAt: expect.any(String) }]);
    expect(opened.broken.map((module) => module.folder).sort()).toEqual(["broken", "empty"]);
  });

  it("puts the opened workspace at the top of the recent list", async () => {
    const first = await createWorkspace(parent, "First");
    const second = await createWorkspace(parent, "Second");
    await openWorkspace(first.path);
    expect((await listRecent()).map((entry) => entry.id)).toEqual([first.id, second.id]);
  });

  it("finds a workspace by id while it is on the recent list", async () => {
    const created = await createWorkspace(parent, "Line A");
    expect((await openWorkspaceById(created.id)).path).toBe(created.path);
    await expect(openWorkspaceById(crypto.randomUUID())).rejects.toBeInstanceOf(WorkspaceNotFoundError);

    await rename(created.path, path.join(parent, "Moved.kinemate"));
    await expect(openWorkspaceById(created.id)).rejects.toBeInstanceOf(NotAWorkspaceError);
  });
});
