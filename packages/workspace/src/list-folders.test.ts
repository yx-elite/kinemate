import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FolderNotFoundError } from "./errors.ts";
import { listFolders } from "./list-folders.ts";
import { saveSettings } from "./settings-store.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

useTempHome();

describe("listFolders", () => {
  it("lists folders only, skips hidden ones and marks workspaces", async () => {
    const root = await tempFolder("browse");
    for (const name of ["beta", "Alpha", ".hidden", "Line A.kinemate", "folder 10", "folder 2"]) await mkdir(path.join(root, name));
    await writeFile(path.join(root, "notes.txt"), "");

    const listing = await listFolders(root);
    expect(listing.path).toBe(root);
    expect(listing.parent).toBe(path.dirname(root));
    expect(listing.workspace).toBe(false);
    expect(listing.folders.map((folder) => folder.name)).toEqual(["Alpha", "beta", "folder 2", "folder 10", "Line A.kinemate"]);
    expect(listing.folders.filter((folder) => folder.workspace).map((folder) => folder.path)).toEqual([path.join(root, "Line A.kinemate")]);
  });

  it("has no parent at the top of a drive", async () => {
    expect((await listFolders(path.parse(os.tmpdir()).root)).parent).toBeNull();
  });

  it("says so when the folder doesn't exist or is a file", async () => {
    const root = await tempFolder("browse");
    await writeFile(path.join(root, "notes.txt"), "");
    await expect(listFolders(path.join(root, "missing"))).rejects.toBeInstanceOf(FolderNotFoundError);
    await expect(listFolders(path.join(root, "notes.txt"))).rejects.toBeInstanceOf(FolderNotFoundError);
  });

  it("starts in the default folder from Settings, and offers the home folder", async () => {
    const chosen = await tempFolder("default");
    await saveSettings({ defaultFolder: chosen });
    const listing = await listFolders();
    expect(listing.path).toBe(chosen);
    expect(listing.places).toContainEqual({ label: "Home", path: os.homedir(), kind: "home" });
  });
});
