import { readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { WorkspaceNotFoundError } from "./errors.ts";
import { openWorkspace } from "./open-workspace.ts";
import { clearRecent, findWorkspacePath, listRecent, removeRecent } from "./recent.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";
import { summarizeWorkspace } from "./workspace-summary.ts";

useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("parent");
});

const ids = async () => (await listRecent()).map((entry) => entry.id);

describe("recent list", () => {
  it("keeps the newest first, and each workspace once", async () => {
    const a = await createWorkspace(parent, "A");
    const b = await createWorkspace(parent, "B");
    const c = await createWorkspace(parent, "C");
    expect(await ids()).toEqual([c.id, b.id, a.id]);

    await openWorkspace(a.path);
    await openWorkspace(a.path);
    expect(await ids()).toEqual([a.id, c.id, b.id]);
  });

  it("keeps at most 20", async () => {
    const made = [];
    for (let i = 1; i <= 22; i++) made.push(await createWorkspace(parent, `Line ${i}`));
    expect(await ids()).toEqual(made.slice(2).reverse().map((workspace) => workspace.id));
  });

  it("hides a workspace whose folder is gone, and shows it again when it comes back", async () => {
    const a = await createWorkspace(parent, "A");
    const b = await createWorkspace(parent, "B");
    const away = path.join(parent, "away");
    await rename(a.path, away);
    expect(await ids()).toEqual([b.id]);

    await rename(away, a.path);
    expect(await ids()).toEqual([b.id, a.id]);
  });

  it("removes one or all workspaces without touching their folders", async () => {
    const a = await createWorkspace(parent, "A");
    const b = await createWorkspace(parent, "B");
    await removeRecent(a.id);
    expect(await ids()).toEqual([b.id]);
    await clearRecent();
    expect(await ids()).toEqual([]);
    expect((await readdir(parent)).sort()).toEqual(["A.kinemate", "B.kinemate"]);
  });

  it("finds a folder by id, and refuses an id it doesn't know", async () => {
    const a = await createWorkspace(parent, "A");
    expect(await findWorkspacePath(a.id)).toBe(a.path);
    await expect(findWorkspacePath(crypto.randomUUID())).rejects.toBeInstanceOf(WorkspaceNotFoundError);
  });
});

describe("summarizeWorkspace", () => {
  it("gives a card its name, folder and number of modules", async () => {
    const a = await createWorkspace(parent, "Line A");
    await addModule(a.path, "Infeed");
    await addModule(a.path, "Gripper");
    const [entry] = await listRecent();
    expect(await summarizeWorkspace(entry)).toMatchObject({ id: a.id, name: "Line A", path: a.path, modules: 2, network: false, problem: null });
  });

  it("explains a workspace.json that can't be read", async () => {
    const a = await createWorkspace(parent, "Line A");
    await writeFile(path.join(a.path, "workspace.json"), "{ broken");
    const [entry] = await listRecent();
    const card = await summarizeWorkspace(entry);
    expect(card).toMatchObject({ name: "Line A", modules: 0 });
    expect(card.problem).toContain("workspace.json");
  });
});
