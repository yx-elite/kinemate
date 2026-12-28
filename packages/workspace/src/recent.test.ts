import { chmod, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pinOf } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addModule } from "./add-module.ts";
import { createWorkspace } from "./create-workspace.ts";
import { WorkspaceNotFoundError } from "./errors.ts";
import { LOCK_TIMING } from "./lock/lock.ts";
import { takeLock } from "./lock/take-lock.ts";
import { type LockWatch, watchLock } from "./lock/watch-lock.ts";
import { openWorkspace } from "./open-workspace.ts";
import { modulePaths } from "./paths.ts";
import { loadSettings, saveSettings, updateSettings } from "./settings-store.ts";
import { addRecent, clearRecent, findWorkspacePath, listRecent, removeRecent } from "./recent.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";
import { type LockOf, listRecentBuilders, listSearchWorkspaces, listTabWorkspaces, loadHome } from "./workspace-summary.ts";

useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("parent");
});
afterEach(() => {
  vi.useRealTimers();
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

  it("keeps at most 100 workspaces and 300 modules", async () => {
    // One short of each limit, written at once: opening 100 workspaces one by one takes long.
    const lastOpenedAt = new Date(0).toISOString();
    const old = Array.from({ length: 99 }, (_, i) => ({ id: crypto.randomUUID(), path: path.join(parent, `Old ${i}`), lastOpenedAt }));
    const oldModules = Array.from({ length: 299 }, (_, i) => ({ workspaceId: old[i % 99].id, moduleId: `module-${i}`, lastOpenedAt }));
    await updateSettings((settings) => ({ ...settings, recentWorkspaces: old, recentModules: oldModules }));

    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    await addRecent(a, path.join(parent, "A"), "infeed");
    await addRecent(b, path.join(parent, "B"), "infeed");
    const { recentWorkspaces, recentModules } = await loadSettings();
    expect(recentWorkspaces.map(({ id }) => id)).toEqual([b, a, ...old.slice(0, 98).map(({ id }) => id)]);
    expect(recentModules.map(({ workspaceId }) => workspaceId)).toEqual([b, a, ...oldModules.slice(0, 298).map(({ workspaceId }) => workspaceId)]);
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

describe("loadHome", () => {
  it("gives each workspace its name, folder and first modules, in their usual order, and the modules opened last", async () => {
    const a = await createWorkspace(parent, "Line A");
    for (const name of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) await addModule(a.path, name);
    const b = await createWorkspace(parent, "Line B");
    await openWorkspace(a.path, "gamma");
    await openWorkspace(a.path, "beta");
    // A module that isn't there counts as opening the workspace alone.
    await openWorkspace(b.path, "nothing");
    await saveSettings({ pin: { id: pinOf(a.id), on: true } });
    await saveSettings({ pin: { id: pinOf(a.id, "epsilon"), on: true } });

    const { workspaces, lately } = await loadHome();
    expect(workspaces.map(({ id }) => id)).toEqual([a.id, b.id]);
    expect(workspaces[0]).toMatchObject({ id: a.id, name: "Line A", path: a.path, count: 5, problem: null });
    const shown = workspaces[0].modules;
    expect(shown).toHaveLength(4);
    expect(shown.slice(0, 3).map(({ id }) => id)).toEqual(["epsilon", "beta", "gamma"]);
    expect(shown[1]).toMatchObject({ name: "Beta", revision: null, parts: null, cycle: null, version: null, openedAt: expect.any(String) });
    expect(lately.map(({ workspace, module }) => [workspace.name, module.name])).toEqual([
      ["Line A", "Beta"],
      ["Line A", "Gamma"],
    ]);
  });

  it("says which modules can't be read, instead of leaving them out", async () => {
    const a = await createWorkspace(parent, "Line A");
    await addModule(a.path, "Alpha");
    const { id } = await addModule(a.path, "Beta");
    // From a newer Kinemate: refused at once, as a file is that the disk doesn't let you read.
    await writeFile(modulePaths(a.path, id).current, '{ "format": 99 }');
    const listed = { modules: [{ id: "alpha" }], broken: [{ folder: id, problem: expect.stringContaining("current.json") }], problem: null };
    expect((await loadHome()).workspaces).toMatchObject([{ ...listed, count: 1 }]);
    expect(await listSearchWorkspaces()).toMatchObject([listed]);
  });

  it("explains a workspace.json that can't be read", async () => {
    const a = await createWorkspace(parent, "Line A");
    await writeFile(path.join(a.path, "workspace.json"), "{ broken");
    const [card] = (await loadHome()).workspaces;
    expect(card).toMatchObject({ name: "Line A", count: 0, modules: [] });
    expect(card.problem).toContain("workspace.json");
  });
});

describe("listRecentBuilders", () => {
  it("lists who builds which module, yours too, and one whose heartbeat stood still as not responding", async () => {
    const a = await createWorkspace(parent, "Line A");
    const conveyor = await addModule(a.path, "Conveyor");
    const gripper = await addModule(a.path, "Gripper");
    await addModule(a.path, "Feeder");
    const ali = { user: "Ali", computer: "Computer B" };
    const you = { user: "Engineer A", computer: "Computer A" };
    await takeLock(a.path, conveyor.id, ali);
    await takeLock(a.path, gripper.id, you);
    let now = Date.now();
    const watches: Record<string, LockWatch> = {};
    const lockOf: LockOf = ({ root, moduleId }) => (watches[moduleId] ??= watchLock(root, moduleId, { clock: () => now, you })).check();
    // The free Feeder is left out.
    const expectBuilders = async (state: string) => {
      const builders = await listRecentBuilders(lockOf);
      expect(Object.keys(builders)).toEqual([a.id]);
      expect(builders[a.id]).toHaveLength(2);
      expect(builders[a.id]).toEqual(
        expect.arrayContaining([
          { moduleId: conveyor.id, module: "Conveyor", person: ali, mine: false, state },
          { moduleId: gripper.id, module: "Gripper", person: you, mine: true, state },
        ]),
      );
    };

    await expectBuilders("building");
    now += LOCK_TIMING.staleAfter;
    await expectBuilders("not-responding");
  });

  it("leaves out only the module whose lock can't be read, and still says who builds the others", async () => {
    const a = await createWorkspace(parent, "Line A");
    const conveyor = await addModule(a.path, "Conveyor");
    const gripper = await addModule(a.path, "Gripper");
    const b = await createWorkspace(parent, "Line B");
    const feeder = await addModule(b.path, "Feeder");
    for (const [root, id] of [[a.path, gripper.id], [b.path, feeder.id]]) await takeLock(root, id, { user: "Ali", computer: "Computer B" });
    // A teammate builds it with a newer Kinemate.
    await writeFile(modulePaths(a.path, conveyor.id).lock, JSON.stringify({ format: 2, token: "x" }));

    const builders = await listRecentBuilders(({ root, moduleId }) => watchLock(root, moduleId).check());
    expect(Object.fromEntries(Object.entries(builders).map(([id, each]) => [id, each.map(({ module }) => module)]))).toEqual({ [a.id]: ["Gripper"], [b.id]: ["Feeder"] });
  });

  it("shows your profile as it is now on your own lock, not the one saved when you started", async () => {
    const a = await createWorkspace(parent, "Line A");
    const conveyor = await addModule(a.path, "Conveyor");
    const you = { user: "Engineer A", computer: "Computer A" };
    await takeLock(a.path, conveyor.id, you);
    const profile = { name: "Aisha", picture: { seed: "new-face", colour: 3 } };
    await saveSettings({ profile });
    const lockOf: LockOf = ({ root, moduleId }) => watchLock(root, moduleId, { you }).check();
    const [builder] = (await listRecentBuilders(lockOf))[a.id] ?? [];
    expect(builder?.person).toMatchObject(profile);
  });
});

describe("listTabWorkspaces and cached poll path", () => {
  it("lists only the requested workspaces with their module names, broken modules, and problems", async () => {
    const a = await createWorkspace(parent, "Line A");
    await addModule(a.path, "Conveyor");
    const b = await createWorkspace(parent, "Line B");
    await addModule(b.path, "Ignored");
    const c = await createWorkspace(parent, "Line C");
    await writeFile(path.join(c.path, "workspace.json"), "{ broken");

    const listed = await listTabWorkspaces([a.id, c.id]);
    expect(listed.map((ws) => ws.id).sort()).toEqual([a.id, c.id].sort());
    expect(listed.find((ws) => ws.id === a.id)).toMatchObject({ name: "Line A", problem: null, broken: [], modules: [{ id: "conveyor", name: "Conveyor" }] });
    expect(listed.find((ws) => ws.id === c.id)?.problem).toContain("workspace.json");
    expect(await listTabWorkspaces([])).toEqual([]);
  });

  it("caches findWorkspacePath for polling, expires after TTL to follow a renamed folder, and invalidates immediately when removed", async () => {
    const a = await createWorkspace(parent, "Line A");
    vi.useFakeTimers();
    const start = Date.now();
    vi.setSystemTime(start);
    expect(await findWorkspacePath(a.id, { cached: true })).toBe(a.path);

    // Simulate a teammate renaming the workspace folder on disk with old folder name recorded.
    const renamed = path.join(parent, "Line A Renamed.kinemate");
    const wsFile = JSON.parse(await (await import("node:fs/promises")).readFile(path.join(a.path, "workspace.json"), "utf8"));
    await writeFile(path.join(a.path, "workspace.json"), JSON.stringify({ ...wsFile, name: "Line A Renamed", folders: [path.basename(a.path), path.basename(renamed)] }));
    await rename(a.path, renamed);

    // Still inside TTL: poll path cache serves the cached path without re-reading disk.
    expect(await findWorkspacePath(a.id, { cached: true })).toBe(a.path);

    // Once TTL expires, the next poll follows the renamed folder.
    vi.setSystemTime(start + 6_000);
    expect(await findWorkspacePath(a.id, { cached: true })).toBe(renamed);

    await removeRecent(a.id);
    await expect(findWorkspacePath(a.id, { cached: true })).rejects.toBeInstanceOf(WorkspaceNotFoundError);
  });

  it("keeps a workspace whose workspace.json is temporarily unreadable in listRecent while hiding one whose file is gone", async () => {
    const a = await createWorkspace(parent, "Line A");
    const b = await createWorkspace(parent, "Line B");
    const fileA = path.join(a.path, "workspace.json");
    if (process.platform !== "win32" && process.getuid?.() !== 0) {
      await chmod(fileA, 0o000);
      try {
        expect(await ids()).toEqual([b.id, a.id]);
      } finally {
        await chmod(fileA, 0o644);
      }
    }
    await rename(b.path, path.join(parent, "Gone.kinemate"));
    expect(await ids()).toEqual([a.id]);
  });
});
