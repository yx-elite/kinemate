import { readdir } from "node:fs/promises";
import path from "node:path";
import { say } from "@kinemate/words";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { InvalidNameError, LockLostError, ModuleExistsError, RenamedMeanwhileError } from "./errors.ts";
import { listModules } from "./list-modules.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { renameModule } from "./rename-module.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();
let root: string;
beforeEach(async () => {
  root = (await createWorkspace(await tempFolder("parent"), "Test Line")).path;
  await addModule(root, "Infeed");
  await addModule(root, "Gripper");
});

const names = async () => (await listModules(root)).modules.map((module) => `${module.id}: ${module.name}`).sort();

describe("renameModule", () => {
  it("changes the name and keeps the folder", async () => {
    const held = await takeLock(root, "infeed");
    expect(await renameModule(held, "Infeed", "  Pallet infeed ")).toBe("Pallet infeed");
    expect(await names()).toEqual(["gripper: Gripper", "infeed: Pallet infeed"]);
    expect((await readdir(path.join(root, "modules"))).sort()).toEqual(["gripper", "infeed"]);
  });

  it("saves nothing when someone renamed it after you saw its name", async () => {
    const held = await takeLock(root, "infeed");
    await renameModule(held, "Infeed", "Outfeed");
    await expect(renameModule(held, "Infeed", "Feeder")).rejects.toThrow(new RenamedMeanwhileError(say("errors.moduleRenamed", { name: "Outfeed" })));
    expect(await names()).toContain("infeed: Outfeed");
  });

  it("refuses a name another module has, in any case, but allows its own in a new case", async () => {
    const held = await takeLock(root, "infeed");
    await expect(renameModule(held, "Infeed", "GRIPPER")).rejects.toBeInstanceOf(ModuleExistsError);
    expect(await renameModule(held, "Infeed", "INFEED")).toBe("INFEED");
  });

  it("refuses a name a new module could not have", async () => {
    const held = await takeLock(root, "infeed");
    await expect(renameModule(held, "Infeed", "In/feed")).rejects.toBeInstanceOf(InvalidNameError);
    expect(await names()).toContain("infeed: Infeed");
  });

  it("refuses after someone else took the lock", async () => {
    const held = await takeLock(root, "infeed");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(renameModule(held, "Infeed", "Outfeed")).rejects.toBeInstanceOf(LockLostError);
    expect(await names()).toContain("infeed: Infeed");
  });

  it("refuses a new module with the renamed one's new name, and lets its old one go to a new module, in a folder of its own", async () => {
    await renameModule(await takeLock(root, "infeed"), "Infeed", "Outfeed");
    await expect(addModule(root, "outfeed")).rejects.toBeInstanceOf(ModuleExistsError);
    expect(await addModule(root, "Infeed")).toMatchObject({ id: "infeed-2", name: "Infeed" });
    expect(await names()).toEqual(["gripper: Gripper", "infeed-2: Infeed", "infeed: Outfeed"]);
  });
});
