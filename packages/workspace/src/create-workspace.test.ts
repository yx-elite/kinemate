import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkspace } from "./create-workspace.ts";
import { FolderNotFoundError, InvalidNameError, WorkspaceExistsError } from "./errors.ts";
import * as writes from "./fs/write-json-safely.ts";
import { listRecent } from "./recent.ts";
import { tempFolder, tree, useTempHome } from "./test-helpers.ts";

// The real thing, but a test can make one write fail.
vi.mock("./fs/write-json-safely.ts", { spy: true });
useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("parent");
});

describe("createWorkspace", () => {
  it("makes exactly workspace.json, modules/ and exports/", async () => {
    const workspace = await createWorkspace(parent, "Test Line");
    expect(workspace.path).toBe(path.join(parent, "Test Line.kinemate"));
    expect(await tree(workspace.path)).toEqual(["exports/", "modules/", "workspace.json"]);

    const file = JSON.parse(await readFile(path.join(workspace.path, "workspace.json"), "utf8"));
    expect(file).toMatchObject({
      format: 1,
      id: workspace.id,
      name: "Test Line",
      units: "mm",
      createdBy: { user: os.userInfo().username, computer: os.hostname() },
    });
  });

  it("fails with WorkspaceExistsError when the folder exists, and leaves that folder as it was", async () => {
    const old = path.join(parent, "Test Line.kinemate");
    await mkdir(old);
    await writeFile(path.join(old, "notes.txt"), "keep me");

    await expect(createWorkspace(parent, "Test Line")).rejects.toBeInstanceOf(WorkspaceExistsError);
    expect(await tree(old)).toEqual(["notes.txt"]);
    expect(await readFile(path.join(old, "notes.txt"), "utf8")).toBe("keep me");
  });

  it("leaves nothing behind when workspace.json can't be written, so the same name works on the next try", async () => {
    vi.mocked(writes.writeJsonSafely).mockRejectedValueOnce(Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }));
    await expect(createWorkspace(parent, "Line B")).rejects.toThrow("ENOSPC");
    expect(await readdir(parent)).toEqual([]);
    expect(await createWorkspace(parent, "Line B")).toMatchObject({ name: "Line B" });
  });

  it.each(["Line<1", "Line>1", "A:B", 'Say "hi"', "a/b", "a\\b", "a|b", "Why?", "Star*", "../escape", "Line.", "CON", "", "   "])(
    "refuses %j before any folder is made",
    async (name) => {
      await expect(createWorkspace(parent, name)).rejects.toBeInstanceOf(InvalidNameError);
      expect(await readdir(parent)).toEqual([]);
    },
  );

  it("puts the new workspace at the top of the recent list", async () => {
    await createWorkspace(parent, "First");
    const second = await createWorkspace(parent, "Second");
    expect((await listRecent())[0]).toMatchObject({ id: second.id, path: second.path });
  });

  it("says so when the parent folder doesn't exist", async () => {
    await expect(createWorkspace(path.join(parent, "missing"), "Line")).rejects.toBeInstanceOf(FolderNotFoundError);
  });
});
