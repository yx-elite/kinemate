import { beforeEach, expect, it, vi } from "vitest";
import { createWorkspace } from "./create-workspace.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";

/** The workspace whose drive drops while its modules are listed. */
const dropped = vi.hoisted(() => ({ root: "" }));
vi.mock("./list-modules.ts", async (original) => {
  const real = await original<typeof import("./list-modules.ts")>();
  const listModules: typeof real.listModules = async (root) => {
    if (root === dropped.root) throw Object.assign(new Error("ENOTCONN: socket is not connected, scandir"), { code: "ENOTCONN" });
    return real.listModules(root);
  };
  return { ...real, listModules };
});

const { loadHome } = await import("./workspace-summary.ts");

useTempHome();
let parent: string;
beforeEach(async () => {
  parent = await tempFolder("parent");
});

it("still shows Home when one drive stops answering, and says so on that workspace", async () => {
  const away = await createWorkspace(parent, "Away");
  await createWorkspace(parent, "Here");
  dropped.root = away.path;
  const { workspaces } = await loadHome();
  expect(workspaces.map(({ name, problem }) => [name, problem])).toEqual([
    ["Here", null],
    ["Away", "The drive stopped answering. Check its connection, then try again."],
  ]);
});
