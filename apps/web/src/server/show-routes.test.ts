import { createWorkspace, modulePaths } from "@kinemate/workspace";
import { afterEach, expect, it, vi } from "vitest";
import { POST as showModule } from "@/app/api/workspaces/[id]/modules/[module]/show/route";
import { POST as showWorkspace } from "@/app/api/workspaces/[id]/show/route";
import { showInFolder } from "./show-in-folder";
import { tempHome } from "./temp-home";

// The menu rows "Show in Finder", with no real window: only which folder they ask for.
vi.mock("./show-in-folder", () => ({ showInFolder: vi.fn(async () => {}) }));

const home = tempHome();
afterEach(() => void vi.mocked(showInFolder).mockClear());

const ask = () => new Request("http://127.0.0.1:3000/api/x", { method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "content-type": "application/json" }, body: "{}" });

it("shows a workspace's folder, and a module's folder inside it", async () => {
  const workspace = await createWorkspace(home(), "Line");
  expect((await showWorkspace(ask(), { params: Promise.resolve({ id: workspace.id }) })).ok).toBe(true);
  expect(showInFolder).toHaveBeenLastCalledWith(workspace.path);
  expect((await showModule(ask(), { params: Promise.resolve({ id: workspace.id, module: "infeed" }) })).ok).toBe(true);
  expect(showInFolder).toHaveBeenLastCalledWith(modulePaths(workspace.path, "infeed").root);
});

it("never opens a folder outside the workspace, or of a workspace it doesn't know", async () => {
  const workspace = await createWorkspace(home(), "Line");
  expect((await showModule(ask(), { params: Promise.resolve({ id: workspace.id, module: "../outside" }) })).ok).toBe(false);
  expect((await showWorkspace(ask(), { params: Promise.resolve({ id: crypto.randomUUID() }) })).ok).toBe(false);
  expect(showInFolder).not.toHaveBeenCalled();
});
