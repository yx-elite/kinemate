import { cp, mkdir, readFile, rename, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { NotAWorkspaceError, WorkspaceNotFoundError } from "./errors.ts";
import { openWorkspace, openWorkspaceById } from "./open-workspace.ts";
import { findWorkspacePath, idOnList, listRecent, removeRecent } from "./recent.ts";
import { updateSettings } from "./settings-store.ts";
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
    expect(opened.modules).toEqual([{ id: "infeed", name: "Infeed", revision: null, updatedAt: expect.any(String) }]);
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

describe("a workspace in more than one folder", () => {
  afterEach(() => vi.restoreAllMocks());

  /** A copy of the workspace at `from`, as Finder or Explorer makes one: with the same id in its workspace.json. */
  async function copyOf(from: string, name: string): Promise<string> {
    const folder = path.join(parent, `${name}.kinemate`);
    await cp(from, folder, { recursive: true });
    return folder;
  }
  const places = async () => Object.fromEntries((await listRecent()).map(({ id, path }) => [id, path]));

  it("gives a copy its own place on the list, and leaves the first one and the files of both as they are", async () => {
    const line = await createWorkspace(parent, "Line A");
    const backup = await copyOf(line.path, "Backup");
    const file = await readFile(path.join(backup, "workspace.json"), "utf8");

    const opened = await openWorkspace(backup);
    expect(opened).toMatchObject({ name: "Line A", path: backup });
    expect(await places()).toEqual({ [line.id]: line.path, [opened.id]: backup });
    expect((await openWorkspaceById(line.id)).path).toBe(line.path);
    expect(await openWorkspaceById(opened.id)).toMatchObject({ id: opened.id, path: backup });
    expect(await readFile(path.join(backup, "workspace.json"), "utf8")).toBe(file);
  });

  it("knows a copy again after it was off the list, or was moved, so its pins and chats stay with it", async () => {
    const line = await createWorkspace(parent, "Line A");
    const backup = await copyOf(line.path, "Backup");
    const { id } = await openWorkspace(backup);
    await removeRecent(id);
    expect((await openWorkspace(backup)).id).toBe(id);

    const moved = path.join(parent, "Moved.kinemate");
    await rename(backup, moved);
    expect(await openWorkspace(moved)).toMatchObject({ id, path: moved });
    // A new copy where the first copy stood is another one again.
    await copyOf(line.path, "Backup");
    const next = await openWorkspace(backup);
    expect(await places()).toEqual({ [line.id]: line.path, [id]: moved, [next.id]: backup });
  });

  it("still knows a copy after an older Kinemate saved a setting, which leaves out what it is a copy of", async () => {
    const line = await createWorkspace(parent, "Line A");
    const backup = await copyOf(line.path, "Backup");
    const { id } = await openWorkspace(backup);
    await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.map(({ copyOf: _, ...entry }) => entry) }));

    expect(await idOnList(backup, line.id)).toBe(id);
    expect((await openWorkspaceById(id)).id).toBe(id);
    expect(await places()).toEqual({ [line.id]: line.path, [id]: backup });
  });

  it("keeps a copy apart while the first one's workspace.json is damaged", async () => {
    const line = await createWorkspace(parent, "Line A");
    const backup = await copyOf(line.path, "Backup");
    await writeFile(path.join(line.path, "workspace.json"), "{ cut");
    expect((await openWorkspace(backup)).id).not.toBe(line.id);
    expect(await findWorkspacePath(line.id)).toBe(line.path);
  });

  it("follows a workspace that was moved or renamed, by the same id", async () => {
    const line = await createWorkspace(parent, "Line A");
    const moved = path.join(parent, "Moved.kinemate");
    await rename(line.path, moved);
    expect(await openWorkspace(moved)).toMatchObject({ id: line.id, path: moved });
    expect(await places()).toEqual({ [line.id]: moved });
  });

  it("stays at the path you opened first when you open the same folder by another one", async () => {
    const line = await createWorkspace(parent, "Line A");
    const link = path.join(await tempFolder("link"), "Z");
    await symlink(parent, link, "junction");
    expect(await openWorkspace(path.join(link, "Line A.kinemate"))).toMatchObject({ id: line.id, path: line.path });
    expect(await places()).toEqual({ [line.id]: line.path });
  });

  it.skipIf(process.platform === "linux")("takes a path in another case for the same folder", async () => {
    const line = await createWorkspace(parent, "Line A");
    expect(await openWorkspace(path.join(parent, "LINE A.kinemate"))).toMatchObject({ id: line.id, path: line.path });
  });

  describe("while the drive of the first one is away", () => {
    const away = process.platform === "win32" ? "Q:\\" : "/Volumes/Kinemate test drive that is not there";
    const share = path.join(away, "Line A.kinemate");
    /** A workspace on a network drive that dropped, and its folder on a drive that is there. */
    async function awayFrom() {
      const line = await createWorkspace(parent, "Line A");
      await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.map((entry) => ({ ...entry, path: share })) }));
      return line;
    }

    it("takes a folder on your own disk for a copy, so your windows wait for the drive", async () => {
      const copy = await awayFrom();
      expect((await openWorkspace(copy.path)).id).not.toBe(copy.id);
      expect(await findWorkspacePath(copy.id)).toBe(share);
    });

    it("takes a folder on another drive for the same workspace, as its drive may have a new letter or name", async () => {
      const line = await awayFrom();
      vi.spyOn(os, "homedir").mockReturnValue(process.platform === "win32" ? "R:\\ada" : "/Volumes/Home/ada");
      expect(await openWorkspace(line.path)).toMatchObject({ id: line.id, path: line.path });
      expect(await findWorkspacePath(line.id)).toBe(line.path);
    });
  });
});
