import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { InvalidNameError, ModuleExistsError, NotAWorkspaceError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import * as writes from "./fs/write-json-safely.ts";
import { listModules } from "./list-modules.ts";
import { tempFolder, tree, useTempHome } from "./test-helpers.ts";

// The real thing, but a test can make one write fail.
vi.mock("./fs/write-json-safely.ts", { spy: true });
useTempHome();
let root: string;
beforeEach(async () => {
  root = (await createWorkspace(await tempFolder("parent"), "Test Line")).path;
});

const modulesIn = (workspace: string) => readdir(path.join(workspace, "modules"));

describe("addModule", () => {
  it("makes exactly module.json, source/, cache/ and versions/", async () => {
    const added = await addModule(root, "Infeed");
    expect(added).toEqual({ id: "infeed", name: "Infeed", revision: null, updatedAt: expect.any(String) });

    const folder = path.join(root, "modules", "infeed");
    expect(await tree(folder)).toEqual(["cache/", "module.json", "source/", "versions/"]);
    const file = JSON.parse(await readFile(path.join(folder, "module.json"), "utf8"));
    expect(file).toMatchObject({ format: 1, id: "infeed", name: "Infeed", kind: "module" });
  });

  it("lets exactly one of two people win when both add the same name at the same moment", async () => {
    for (const [first, second] of [
      ["Infeed", "Infeed"],
      ["Gripper", "GRIPPER"],
      ["Labeller", "labeller"],
    ]) {
      const results = await Promise.allSettled([addModule(root, first), addModule(root, second)]);
      const winners = results.filter((result) => result.status === "fulfilled");
      const losers = results.filter((result) => result.status === "rejected");
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect((losers[0] as PromiseRejectedResult).reason).toBeInstanceOf(ModuleExistsError);
    }
    expect((await modulesIn(root)).sort()).toEqual(["gripper", "infeed", "labeller"]);
  });

  it('counts "Infeed" and "infeed" as the same name', async () => {
    await addModule(root, "Infeed");
    await expect(addModule(root, "infeed")).rejects.toBeInstanceOf(ModuleExistsError);
    await expect(addModule(root, " INFEED ")).rejects.toBeInstanceOf(ModuleExistsError);
  });

  it("gives a free name the next free folder when another module has its folder", async () => {
    await addModule(root, "Pick & Place");
    expect(await addModule(root, "Pick Place")).toMatchObject({ id: "pick-place-2", name: "Pick Place" });
    expect(await addModule(root, "Pick + Place")).toMatchObject({ id: "pick-place-3", name: "Pick + Place" });
    expect((await listModules(root)).modules.map(({ id, name }) => `${id}: ${name}`).sort()).toEqual(["pick-place-2: Pick Place", "pick-place-3: Pick + Place", "pick-place: Pick & Place"]);
  });

  it("refuses a name whose folder holds a module that can't be read, as it may have that name", async () => {
    await addModule(root, "Infeed");
    await writeFile(path.join(root, "modules", "infeed", "module.json"), "{");
    await expect(addModule(root, "Infeed")).rejects.toBeInstanceOf(ModuleExistsError);
    expect(await modulesIn(root)).toEqual(["infeed"]);
  });

  it("leaves nothing behind when module.json can't be written, so the same name works on the next try", async () => {
    vi.mocked(writes.writeJsonSafely).mockRejectedValueOnce(Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }));
    await expect(addModule(root, "Gripper")).rejects.toThrow("ENOSPC");
    expect(await modulesIn(root)).toEqual([]);
    expect(await addModule(root, "Gripper")).toMatchObject({ id: "gripper", name: "Gripper" });
  });

  it.each(["In<feed", "In>feed", "In:feed", 'In"feed', "In/feed", "In\\feed", "In|feed", "In?feed", "In*feed", "Infeed.", "NUL", "con-", "+++"])(
    "refuses %j before any folder is made",
    async (name) => {
      await expect(addModule(root, name)).rejects.toBeInstanceOf(InvalidNameError);
      expect(await modulesIn(root)).toEqual([]);
    },
  );

  it("never makes folders for a workspace whose folder is gone", async () => {
    await rm(root, { recursive: true });
    await expect(addModule(root, "Infeed")).rejects.toBeInstanceOf(NotAWorkspaceError);
    expect(await exists(root)).toBe(false);
  });
});
