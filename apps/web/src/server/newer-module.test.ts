import { readdir } from "node:fs/promises";
import path from "node:path";
import { USUAL_SHARE } from "@kinemate/schema";
import { createWorkspace } from "@kinemate/workspace";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteWorkspace, POST as renameWorkspace } from "@/app/api/workspaces/[id]/route";
import { GET as lockState } from "@/app/api/workspaces/[id]/modules/[module]/lock/route";
import { addFullModule } from "../../../../packages/workspace/test/full-module";
import { contents, saveNewer } from "../../../../packages/workspace/test/newer-files";
import { helperBuilders } from "./builders";
import { helperJobs } from "./jobs";
import { tempHome } from "./temp-home";

// Two copies of Kinemate on one shared folder, a newer and an older one. This helper is the older one, and tries every
// route that can change a module. The newer one is only the files it saved: nobody has it yet.

vi.mock("./show-in-folder", () => ({ showInFolder: async () => {} }));

const home = tempHome();
const ADDRESS = "http://127.0.0.1:3000";
const ROUTES = path.join(import.meta.dirname, "..", "app", "api", "workspaces", "[id]", "modules", "[module]");
const window = crypto.randomUUID();
const RUN = crypto.randomUUID();

type Method = "POST" | "DELETE" | "PATCH" | "PUT";
/** One way to change a module. `file`: the body is that file, and the rest goes into the address. `quiet`: it has nothing to refuse, because it writes nothing into the module. */
type Way = { route: string; method: Method; send?: object; file?: string; quiet?: true; revision?: string };

const run = { hint: "", model: "a-model", effort: "medium" };
const everything = { version: null, opens: null, leaveOut: [], choices: USUAL_SHARE };
const WAYS: Way[] = [
  { route: "", method: "POST", send: { seen: "Infeed", name: "Outfeed" } },
  { route: "", method: "DELETE" },
  { route: "lock", method: "POST", send: { action: "take" } },
  { route: "lock", method: "POST", send: { action: "take-over" } },
  { route: "lock", method: "POST", send: { action: "stop" }, quiet: true },
  { route: "motion", method: "POST", send: { on: "x", changes: [{ change: "target", target: 4 }] } },
  { route: "motion", method: "POST", send: { on: "x", accept: "p001" } },
  { route: "look", method: "POST", send: { quality: null } },
  { route: "placement", method: "POST", send: { placement: { format: 1, up: "z" } } },
  { route: "revisions", method: "POST", send: { name: "c.step" }, file: "ISO-10303-21;\nHEADER;\nENDSEC;\nEND-ISO-10303-21;\n" },
  { route: "revisions/[revision]/fasteners", method: "POST", send: { answers: [{ path: "Top/Box:1", fastener: true }] } },
  { route: "revisions/[revision]/update", method: "POST", send: { answers: {} }, revision: "rev02" },
  { route: "revisions/[revision]/update/ask", method: "POST", send: { question: "q1", answers: {} }, revision: "rev02" },
  { route: "revisions/[revision]/update/ask", method: "DELETE", send: { question: "q1" }, quiet: true },
  { route: "revisions/[revision]/update/preview", method: "POST", send: { answers: {} }, quiet: true },
  { route: "versions", method: "POST", send: { note: "Mine" } },
  { route: "versions/[version]", method: "DELETE" },
  { route: "versions/[version]", method: "PATCH", send: { note: "Mine" } },
  { route: "versions/[version]", method: "PATCH", send: { note: null } },
  { route: "versions/[version]/restore", method: "POST" },
  { route: "jobs", method: "POST", send: { revision: "rev02", kind: "process" } },
  { route: "jobs", method: "DELETE", send: { job: RUN }, quiet: true },
  { route: "ai/runs", method: "POST", send: { ...run, message: "Go", find: true } },
  { route: "ai/runs/[run]", method: "DELETE", quiet: true },
  { route: "ai/runs/[run]/answer", method: "POST", send: { id: "c1", accept: true }, quiet: true },
  { route: "ai/chats/[run]", method: "POST" },
  { route: "ai/chats/[run]", method: "DELETE", quiet: true },
  { route: "ai/chats/[run]/rewind", method: "POST", send: { how: { turn: 0, keepsChat: true } } },
  { route: "ai/chats/[run]/undo", method: "POST" },
  { route: "ai/looked", method: "POST", quiet: true },
  { route: "share", method: "POST", send: { ...everything, name: "Mine" } },
  { route: "share/size", method: "POST", send: everything },
  { route: "share/preview", method: "POST", send: everything },
  { route: "share/video", method: "POST", send: { name: "Mine" }, file: "film" },
  { route: "show", method: "POST", quiet: true },
];
const named = (way: Way) => [`${way.method} ${way.route || "module"} ${JSON.stringify(way.send ?? {})}`, way] as const;

let workspace: { id: string; path: string };
let root: string;
beforeEach(async () => {
  vi.spyOn(helperJobs(), "start").mockResolvedValue(undefined);
  workspace = await createWorkspace(home(), "Line");
  await addFullModule(workspace.path, "Infeed");
  root = path.join(workspace.path, "modules", "infeed");
});

const headers = { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" };
const paramsOf = (revision = "rev01") => ({ params: Promise.resolve({ id: workspace.id, module: "infeed", revision, version: "v001", run: RUN }) });

/** Does one change as this Kinemate's window does, and says how it was answered. */
async function change({ route, method, send = {}, file, revision }: Way): Promise<{ status: number; code?: string }> {
  const handler = (await import(path.join(ROUTES, route, "route.ts")))[method];
  const asked = { window, ...send };
  const request = file === undefined ? new Request(`${ADDRESS}/api/x`, { method, headers, body: JSON.stringify(asked) }) : new Request(`${ADDRESS}/api/x?${new URLSearchParams(asked)}`, { method, headers, body: file });
  const answer: Response = await handler(request, paramsOf(revision));
  return { status: answer.status, code: (await answer.json())?.error?.code };
}

/** Starts building, and waits until the lock's first beat is on disk: it is written in the background. */
async function build() {
  expect(await change({ route: "lock", method: "POST", send: { action: "take" } })).toMatchObject({ status: 200 });
  await expect.poll(() => readdir(path.join(root, "lock-beats"))).toEqual([expect.stringMatching(/^[0-9a-f-]+\.json$/)]);
}

/** How the module's lock looks to this Kinemate's window. */
const state = async () => (await lockState(new Request(`${ADDRESS}/api/x?window=${window}`, { headers }), paramsOf() as never)).json();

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
