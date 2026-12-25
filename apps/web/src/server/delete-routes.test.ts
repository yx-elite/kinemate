import { addModule, createWorkspace, listChats, startChat } from "@kinemate/workspace";
import { asIs } from "@kinemate/words";
import { expect, it } from "vitest";
import { GET as chats } from "@/app/api/workspaces/[id]/modules/[module]/ai/chats/route";
import { GET as current } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/current/route";
import { GET as jobs } from "@/app/api/workspaces/[id]/modules/[module]/jobs/route";
import { DELETE as deleteModule } from "@/app/api/workspaces/[id]/modules/[module]/route";
import { DELETE as deleteWorkspace } from "@/app/api/workspaces/[id]/route";
import { helperJobs } from "./jobs";
import { tempHome } from "./temp-home";

const home = tempHome();

const ADDRESS = "http://127.0.0.1:3000";
const request = (method: string, body?: unknown) =>
  new Request(`${ADDRESS}/api/x`, { method, headers: { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });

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
  await startChat(old.id, "infeed", crypto.randomUUID(), { format: 1, startedAt: "2026-12-01T10:00:00.000Z", workspace: { id: old.id, name: "Line A" }, module: { id: "infeed", name: "Infeed" }, revision: "rev01", hint: "The old machine", find: true, adapter: "claude-code" });
  await expect.poll(() => shown(old.id)).toEqual({ jobs: ["failed"], run: "The old machine", chats: 1 });

  const deleted = await (what === "module" ? deleteModule(request("DELETE", { window: crypto.randomUUID() }), infeedOf(old.id)) : deleteWorkspace(request("DELETE"), { params: Promise.resolve({ id: old.id }) }));
  expect(deleted.ok).toBe(true);
  const line = what === "module" ? old : await createWorkspace(home(), "Line A");
  await addModule(line.path, "Infeed");
  expect(await shown(line.id)).toEqual({ jobs: [], run: null, chats: 0 });
  expect(await listChats(old.id, "infeed")).toEqual([]);
});
