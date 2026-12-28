import { chmod, cp, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { deleteModule, deleteWorkspace } from "./delete.ts";
import { DeleteUnfinishedError, LockLostError, NotDeletableError, TrashUnavailableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { listModules } from "./list-modules.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { openWorkspace } from "./open-workspace.ts";
import { modulePaths } from "./paths.ts";
import { addRecent, listRecent } from "./recent.ts";
import { loadSettings, saveSettings } from "./settings-store.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("delete");
});

describe("deleteModule", () => {
  it("deletes the module's whole folder for the builder, and leaves the others", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    const infeed = await addModule(workspace.path, "Infeed");
    await addModule(workspace.path, "Gripper");
    await writeFile(path.join(modulePaths(workspace.path, infeed.id).source, "notes.txt"), "kept until now");

    await deleteModule(await takeLock(workspace.path, infeed.id));

    expect((await listModules(workspace.path)).modules.map((module) => module.name)).toEqual(["Gripper"]);
    expect(await readdir(path.join(workspace.path, "modules"))).toEqual(["gripper"]);
  });

  it("deletes nothing once someone took over", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    const infeed = await addModule(workspace.path, "Infeed");
    const held = await takeLock(workspace.path, infeed.id);
    await releaseLock(held);
    await takeLock(workspace.path, infeed.id, { user: "Engineer B", computer: "Computer B" });

    await expect(deleteModule(held)).rejects.toBeInstanceOf(LockLostError);
    expect(await exists(modulePaths(workspace.path, infeed.id).file)).toBe(true);
  });
});

describe("deleteWorkspace", () => {
  it("moves the workspace folder to Trash under its real name and takes it off every list", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    await addModule(workspace.path, "Infeed");
    await addRecent(workspace.id, workspace.path, "infeed");
    await saveSettings({ pin: { id: `${workspace.id}/infeed`, on: true } });

    await deleteWorkspace(workspace.path, workspace.id);

    expect(await readdir(parent)).toEqual([]);
    expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual(["Line A.kinemate"]);
    expect(await listRecent()).toEqual([]);
    const { recentModules, pinned } = await loadSettings();
    expect({ recentModules, pinned }).toEqual({ recentModules: [], pinned: [] });
  });

  it("handles strange workspace names and keeps their exact name in Trash", async () => {
    const name = "Line 'A' $1; [test] (v2) 产线";
    const workspace = await createWorkspace(parent, name);

    await deleteWorkspace(workspace.path, workspace.id);

    expect(await readdir(parent)).toEqual([]);
    expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual([`${name}.kinemate`]);
    expect(await listRecent()).toEqual([]);
  });

  it("moves only the copy to Trash when you delete a copy, and the first one stays on the recent list", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    await cp(workspace.path, path.join(parent, "Backup.kinemate"), { recursive: true });
    const copy = await openWorkspace(path.join(parent, "Backup.kinemate"));

    await deleteWorkspace(copy.path, copy.id);

    expect(await readdir(parent)).toEqual(["Line A.kinemate"]);
    expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual(["Backup.kinemate"]);
    expect((await listRecent()).map(({ id }) => id)).toEqual([workspace.id]);
  });

  it("leaves the folder under its own name and keeps every list intact when Trash can't take it", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    await addModule(workspace.path, "Infeed");
    await addRecent(workspace.id, workspace.path, "infeed");
    await saveSettings({ pin: { id: workspace.id, on: true } });
    process.env.KINEMATE_TRASH_FAIL = "unavailable";

    await expect(deleteWorkspace(workspace.path, workspace.id)).rejects.toBeInstanceOf(TrashUnavailableError);

    expect(await readdir(parent)).toEqual(["Line A.kinemate"]);
    expect((await listRecent()).map(({ id }) => id)).toEqual([workspace.id]);
    const { recentModules, pinned } = await loadSettings();
    expect(recentModules.map(({ moduleId }) => moduleId)).toEqual(["infeed"]);
    expect(pinned).toEqual([workspace.id]);
  });

  it("permanently deletes the workspace without touching Trash when permanent is true", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    await addModule(workspace.path, "Infeed");
    await saveSettings({ pin: { id: workspace.id, on: true } });
    process.env.KINEMATE_TRASH_FAIL = "unavailable";

    await deleteWorkspace(workspace.path, workspace.id, { permanent: true });

    expect(await readdir(parent)).toEqual([]);
    expect(await exists(process.env.KINEMATE_TRASH_DIR!)).toBe(false);
    expect(await listRecent()).toEqual([]);
    expect((await loadSettings()).pinned).toEqual([]);
  });

  // Windows ignores a folder's read-only mark, and root ignores it everywhere, so the delete can't be made to fail there.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "takes the workspace off every list on permanent delete, also when some of its files couldn't be deleted yet",
    async () => {
      const workspace = await createWorkspace(parent, "Line A");
      await addModule(workspace.path, "Infeed");
      await addRecent(workspace.id, workspace.path, "infeed");
      await saveSettings({ pin: { id: workspace.id, on: true } });
      await writeFile(path.join(workspace.path, "exports", "film.mp4"), "film");
      // Its film can't be deleted, as while another program plays it on Windows.
      await chmod(path.join(workspace.path, "exports"), 0o500);
      await expect(deleteWorkspace(workspace.path, workspace.id, { permanent: true })).rejects.toBeInstanceOf(DeleteUnfinishedError);
      const [hidden] = await readdir(parent);
      expect(hidden).toMatch(/^\.deleting-/);
      await chmod(path.join(parent, hidden!, "exports"), 0o700);

      const { recentWorkspaces, recentModules, pinned } = await loadSettings();
      expect({ recentWorkspaces, recentModules, pinned }).toEqual({ recentWorkspaces: [], recentModules: [], pinned: [] });
    },
  );

  it("can be put back from Trash, opened again, and built with no old lock in the way", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    await addModule(workspace.path, "Infeed");
    await deleteWorkspace(workspace.path, workspace.id);

    const trashed = path.join(process.env.KINEMATE_TRASH_DIR!, "Line A.kinemate");
    await rename(trashed, workspace.path);

    const reopened = await openWorkspace(workspace.path);
    expect(reopened.name).toBe("Line A");
    expect(reopened.modules.map((module) => module.name)).toEqual(["Infeed"]);
    const held = await takeLock(reopened.path, "infeed");
    await releaseLock(held);
  });

  it("deletes nothing when the folder now holds another workspace", async () => {
    const old = await createWorkspace(parent, "Line A");
    await rename(old.path, path.join(parent, "Old.kinemate"));
    const other = await createWorkspace(parent, "Line A");

    await expect(deleteWorkspace(other.path, old.id)).rejects.toBeInstanceOf(NotDeletableError);
    expect((await readdir(parent)).sort()).toEqual(["Line A.kinemate", "Old.kinemate"]);
  });

  it("deletes nothing in a folder that isn't a .kinemate folder", async () => {
    const workspace = await createWorkspace(parent, "Line A");
    const renamed = path.join(parent, "Line A");
    await rename(workspace.path, renamed);

    await expect(deleteWorkspace(renamed, workspace.id)).rejects.toBeInstanceOf(NotDeletableError);
    expect(await exists(path.join(renamed, "workspace.json"))).toBe(true);
  });
});
