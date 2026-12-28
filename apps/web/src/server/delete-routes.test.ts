import { readdir, rename } from "node:fs/promises";
import path from "node:path";
import { addModule, createWorkspace, listChats, listRecent, loadSettings, openWorkspace, saveSettings, startChat } from "@kinemate/workspace";
import { asIs } from "@kinemate/words";
import { expect, it, vi } from "vitest";
import { GET as chats } from "@/app/api/workspaces/[id]/modules/[module]/ai/chats/route";
import { GET as current } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/current/route";
import { GET as jobs } from "@/app/api/workspaces/[id]/modules/[module]/jobs/route";
import { DELETE as deleteModule } from "@/app/api/workspaces/[id]/modules/[module]/route";
import { DELETE as deleteWorkspace } from "@/app/api/workspaces/[id]/route";
import { helperBuilders } from "./builders";
import { helperJobs } from "./jobs";
import { tempHome } from "./temp-home";

const home = tempHome();

const ADDRESS = "http://127.0.0.1:3000";
const request = (method: string, body?: unknown) =>
  new Request(`${ADDRESS}/api/x`, { method, headers: { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });

const seedChat = (workspace: { id: string; name: string }) =>
  startChat(workspace.id, "infeed", crypto.randomUUID(), {
    format: 1,
    startedAt: "2026-12-01T10:00:00.000Z",
    workspace,
    module: { id: "infeed", name: "Infeed" },
    revision: "rev01",
    hint: "The old machine",
    find: true,
    adapter: "claude-code",
  });

it.each(["module", "workspace"])("starts a new module with no job and no chat of the one that was there before you deleted the %s", async (what) => {
  const old = await createWorkspace(home(), "Line A");
  await addModule(old.path, "Infeed");
  const infeedOf = (id: string) => ({ params: Promise.resolve({ id, module: "infeed" }) });
  /** What the module's page is told. */
  const shown = async (id: string) => {
    const [listed, run, past] = await Promise.all([jobs, current, chats].map(async (get) => (await get(request("GET"), infeedOf(id))).json()));
    return { jobs: listed.map((job: { state: string }) => job.state), run: run.run?.hint ?? null, chats: past.length };
  };
  // Its STEP file can't be read, and you talked with Kinora about it.
  helperJobs().add({ root: old.path, moduleId: "infeed" }, { kind: "process", revision: "rev01", work: async () => ({ state: "failed", code: "READ_FAILED", said: asIs("OpenCascade couldn't read this STEP file."), log: [] }) });
  await seedChat({ id: old.id, name: "Line A" });
  await expect.poll(() => shown(old.id)).toEqual({ jobs: ["failed"], run: "The old machine", chats: 1 });

  const deleted = await (what === "module" ? deleteModule(request("DELETE", { window: crypto.randomUUID() }), infeedOf(old.id)) : deleteWorkspace(request("DELETE"), { params: Promise.resolve({ id: old.id }) }));
  expect(deleted.ok).toBe(true);
  if (what === "workspace") expect(await readdir(process.env.KINEMATE_TRASH_DIR!)).toEqual(["Line A.kinemate"]);
  const line = what === "module" ? old : await createWorkspace(home(), "Line A");
  await addModule(line.path, "Infeed");
  expect(await shown(line.id)).toEqual({ jobs: [], run: null, chats: 0 });
  expect(await listChats(old.id, "infeed")).toEqual([]);
});

it("keeps folder, lists and chats intact when Trash is unavailable, and deletes permanently only when asked", async () => {
  const workspace = await createWorkspace(home(), "Line A");
  await addModule(workspace.path, "Infeed");
  await saveSettings({ pin: { id: workspace.id, on: true } });
  await seedChat({ id: workspace.id, name: "Line A" });
  vi.stubEnv("KINEMATE_TRASH_FAIL", "unavailable");

  const blocked = await deleteWorkspace(request("DELETE"), { params: Promise.resolve({ id: workspace.id }) });
  expect(blocked.status).toBe(409);
  expect((await blocked.json()).error.code).toBe("TRASH_UNAVAILABLE");
  expect((await readdir(home())).includes("Line A.kinemate")).toBe(true);
  expect((await listRecent()).map(({ id }) => id)).toEqual([workspace.id]);
  expect((await loadSettings()).pinned).toEqual([workspace.id]);
  expect(await listChats(workspace.id, "infeed")).toHaveLength(1);

  const gone = await deleteWorkspace(request("DELETE", { permanent: true }), { params: Promise.resolve({ id: workspace.id }) });
  expect(gone.ok).toBe(true);
  expect((await readdir(home())).includes("Line A.kinemate")).toBe(false);
  expect(await listRecent()).toEqual([]);
  expect((await loadSettings()).pinned).toEqual([]);
  expect(await listChats(workspace.id, "infeed")).toEqual([]);
});

it("frees active locks before trashing so a restored workspace opens and builds again", async () => {
  const workspace = await createWorkspace(home(), "Line A");
  await addModule(workspace.path, "Infeed");
  const builders = helperBuilders();
  const windowA = crypto.randomUUID();
  expect((await builders.act({ root: workspace.path, moduleId: "infeed" }, windowA, "take")).kind).toBe("mine");

  const deleted = await deleteWorkspace(request("DELETE"), { params: Promise.resolve({ id: workspace.id }) });
  expect(deleted.ok).toBe(true);

  await rename(path.join(process.env.KINEMATE_TRASH_DIR!, "Line A.kinemate"), workspace.path);
  const reopened = await openWorkspace(workspace.path);
  const windowB = crypto.randomUUID();
  expect((await builders.act({ root: reopened.path, moduleId: "infeed" }, windowB, "take")).kind).toBe("mine");
  await builders.act({ root: reopened.path, moduleId: "infeed" }, windowB, "stop");
});
