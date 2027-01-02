import { readdir } from "node:fs/promises";
import path from "node:path";
import { createWorkspace } from "@kinemate/workspace";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteWorkspace, POST as renameWorkspace } from "@/app/api/workspaces/[id]/route";
import { GET as lockState } from "@/app/api/workspaces/[id]/modules/[module]/lock/route";
import { addFullModule } from "../../../../packages/workspace/test/full-module";
import { contents, saveNewer } from "../../../../packages/workspace/test/newer-files";
import { helperBuilders } from "./builders";
import { helperJobs } from "./jobs";
import { ADDRESS, changeIn, headers, named, paramsOf, ROUTES, type Way, WAYS, window } from "./module-ways";
import { tempHome } from "./temp-home";

// Two copies of Kinemate on one shared folder, a newer and an older one. This helper is the older one, and tries every
// route that can change a module. The newer one is only the files it saved: nobody has it yet.

vi.mock("./show-in-folder", () => ({ showInFolder: async () => {} }));

const home = tempHome();

let workspace: { id: string; path: string };
let root: string;
beforeEach(async () => {
  // Design is a trial. Its routes refuse in the same way where it is on.
  vi.stubEnv("KINEMATE_MAKE", "1");
  vi.spyOn(helperJobs(), "start").mockResolvedValue(undefined);
  workspace = await createWorkspace(home(), "Line");
  await addFullModule(workspace.path, "Infeed");
  root = path.join(workspace.path, "modules", "infeed");
});

/** Does one change as this Kinemate's window does, and says how it was answered. */
const change = (way: Way) => changeIn(workspace.id, way);

/** Starts building, and waits until the lock's first beat is on disk: it is written in the background. */
async function build() {
  expect(await change({ route: "lock", method: "POST", send: { action: "take" } })).toMatchObject({ status: 200 });
  await expect.poll(() => readdir(path.join(root, "lock-beats"))).toEqual([expect.stringMatching(/^[0-9a-f-]+\.json$/)]);
}

/** How the module's lock looks to this Kinemate's window. */
const state = async () => (await lockState(new Request(`${ADDRESS}/api/x?window=${window}`, { headers }), paramsOf(workspace.id) as never)).json();

/** Every file of the module but the lock's own, which goes when building ends. */
const withoutLock = async () => Object.fromEntries(Object.entries(await contents(root)).filter(([name]) => !/^lock(\.json|-beats\/)/.test(name)));

it("tries every route that can change a module", async () => {
  const files = (await readdir(ROUTES, { recursive: true })).filter((file) => path.basename(file) === "route.ts");
  const found = await Promise.all(files.map(async (file) => Object.keys(await import(path.join(ROUTES, file))).filter((method) => method !== "GET" && method === method.toUpperCase()).map((method) => `${method} ${path.dirname(file).split(path.sep).join("/").replace(/^\.$/, "")}`)));
  // A new route that changes a module goes into WAYS.
  expect([...new Set(WAYS.map(({ route, method }) => `${method} ${route}`))].sort()).toEqual(found.flat().sort());
});

describe("an older Kinemate, in a module a newer one saved", () => {
  it.each(WAYS.map(named))("changes no file and makes none: %s", async (_, way) => {
    await saveNewer(path.join(root, "motion.json"));
    const before = await contents(workspace.path);

    const answer = await change(way);
    if (!way.quiet) expect(answer).toEqual({ status: 409, code: "NEWER_MODULE" });
    expect(answer.status).not.toBe(400);
    expect(await state()).toEqual({ kind: "newer", hidden: ["motion"] });
    expect(await contents(workspace.path)).toEqual(before);
  });

  it("never deletes the workspace, and renames it with every byte of the module as it is", async () => {
    await saveNewer(path.join(root, "motion.json"));
    const before = await contents(root);
    const params = { params: Promise.resolve({ id: workspace.id }) };
    const deleted = await deleteWorkspace(new Request(`${ADDRESS}/api/x`, { method: "DELETE", headers, body: "{}" }), params);
    expect((await deleted.json()).error.code).toBe("NEWER_MODULE");
    expect(await contents(root)).toEqual(before);

    const renamed = await renameWorkspace(new Request(`${ADDRESS}/api/x`, { method: "POST", headers, body: JSON.stringify({ seen: "Line", name: "Line B" }) }), params);
    expect(await renamed.json()).toEqual({ name: "Line B", kept: null });
    expect(await contents(path.join(home(), "Line B.kinemate", "modules", "infeed"))).toEqual(before);
  });
});

describe("an older Kinemate that builds while a newer one's file lands in the module, such as through a sync program", () => {
  it.each(WAYS.map(named))("lets the lock go and writes nothing more: %s", async (_, way) => {
    await build();
    await saveNewer(path.join(root, "motion.json"));
    const before = await withoutLock();

    const answer = await change(way);
    // The lock's own route answers with how the lock is now.
    if (!way.quiet && way.route !== "lock") expect(answer).toEqual({ status: 409, code: "NEWER_MODULE" });
    // At once, before the next look. Sharing has nothing to do with the lock.
    if (!way.quiet && !way.route.startsWith("share")) expect(await contents(root)).not.toHaveProperty("lock.json");
    expect(await state()).toEqual({ kind: "newer", hidden: ["motion"] });
    await expect.poll(() => contents(root)).toEqual({ ...before, "lock-beats": null });
  });

  it("ends at the next look without a click, and at a quit", async () => {
    for (const end of [state, () => helperBuilders().releaseAll()]) {
      await build();
      await saveNewer(path.join(root, "motion.json"));
      const before = await withoutLock();
      await end();
      await expect.poll(() => contents(root)).toEqual({ ...before, "lock-beats": null });
      await saveNewer(path.join(root, "motion.json"), { format: 1 });
    }
  });
});
