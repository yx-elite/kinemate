import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createWorkspace } from "./create-workspace.ts";
import { InvalidNameError, RenamedMeanwhileError, WorkspaceExistsError, WorkspaceNotFoundError } from "./errors.ts";
import { openWorkspaceById } from "./open-workspace.ts";
import { findWorkspacePath, listRecent } from "./recent.ts";
import { moveWorkspaceFolder, renameWorkspace } from "./rename-workspace.ts";
import { updateSettings } from "./settings-store.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();
let parent: string;
let line: { id: string; path: string };
beforeEach(async () => {
  parent = await tempFolder("parent");
  line = await createWorkspace(parent, "Test Line");
});

const file = async () => JSON.parse(await readFile(path.join(line.path, "workspace.json"), "utf8"));

describe("renameWorkspace", () => {
  /** Renames it with its folder, as the helper does. */
  const renameBoth = async (seen: string, name: string) => {
    const { root, folder } = await renameWorkspace(line.id, seen, name);
    if (folder) await moveWorkspaceFolder(root, folder);
    line.path = folder ?? root;
  };

  it("changes the name and its folder, and keeps the id and its place on the list", async () => {
    const before = await file();
    await createWorkspace(parent, "Other");
    await renameBoth("Test Line", "  Line 4 ");
    expect(line.path).toBe(path.join(parent, "Line 4.kinemate"));
    expect(await file()).toEqual({ ...before, name: "Line 4", folders: ["Test Line.kinemate", "Line 4.kinemate"] });
    expect((await readdir(parent)).toSorted()).toEqual(["Line 4.kinemate", "Other.kinemate"]);
    expect((await listRecent()).map((entry) => entry.path)).toEqual([path.join(parent, "Other.kinemate"), line.path]);
    expect(await openWorkspaceById(line.id)).toMatchObject({ id: line.id, name: "Line 4", path: line.path });
  });

  it("changes upper and lower case, and the folder of one that kept its name", async () => {
    await renameBoth("Test Line", "test line");
    expect(await readdir(parent)).toEqual(["test line.kinemate"]);
    // The folder couldn't follow the last time.
    await renameWorkspace(line.id, "test line", "Line 4");
    await renameBoth("Line 4", "Line 4");
    expect(await readdir(parent)).toEqual(["Line 4.kinemate"]);
  });

  it("saves nothing when another folder has the name", async () => {
    await createWorkspace(parent, "Line 4");
    await expect(renameWorkspace(line.id, "Test Line", "Line 4")).rejects.toBeInstanceOf(WorkspaceExistsError);
    expect((await file()).name).toBe("Test Line");
  });

  it("is found again by a teammate whose list has an older place, and never a copy of it", async () => {
    const old = line.path;
    await renameBoth("Test Line", "Line 4");
    await renameBoth("Line 4", "Line 5");
    await cp(line.path, path.join(parent, "Line 5 copy.kinemate"), { recursive: true });
    await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.map((entry) => ({ ...entry, path: old })) }));
    expect((await listRecent()).map(({ id, path: place }) => [id, place])).toEqual([[line.id, line.path]]);
    expect(await findWorkspacePath(line.id)).toBe(line.path);
  });

  it("is found again while its folder still waits for its newest name", async () => {
    const old = line.path;
    await renameBoth("Test Line", "Line 4");
    // Someone builds in it, so its folder stays for now.
    await renameWorkspace(line.id, "Line 4", "Line 5");
    await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.map((entry) => ({ ...entry, path: old })) }));
    expect(await findWorkspacePath(line.id)).toBe(line.path);
  });

  it("saves nothing when someone renamed it after you saw its name", async () => {
    await renameWorkspace(line.id, "Test Line", "Line 4");
    await expect(renameWorkspace(line.id, "Test Line", "Line 5")).rejects.toBeInstanceOf(RenamedMeanwhileError);
    expect((await file()).name).toBe("Line 4");
  });

  it("refuses a name a new workspace could not have", async () => {
    await expect(renameWorkspace(line.id, "Test Line", "Line/4")).rejects.toBeInstanceOf(InvalidNameError);
    expect((await file()).name).toBe("Test Line");
  });

  it("never renames another workspace that stands in its place now", async () => {
    const other = { ...(await file()), id: "7d9f6c1e-2f0b-4c57-9a55-0d6f3f0c8a11" };
    await rm(line.path, { recursive: true });
    await mkdir(line.path);
    await writeFile(path.join(line.path, "workspace.json"), JSON.stringify(other));
    await expect(renameWorkspace(line.id, "Test Line", "Line 4")).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    expect(await file()).toEqual(other);
  });
});
