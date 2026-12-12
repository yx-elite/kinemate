import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { addModule, createWorkspace } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as chat } from "@/app/api/workspaces/[id]/modules/[module]/ai/chats/[run]/route";
import { GET as chats } from "@/app/api/workspaces/[id]/modules/[module]/ai/chats/route";
import { POST as answer } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/[run]/answer/route";
import { DELETE as stop } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/[run]/route";
import { GET as current } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/current/route";
import { POST as startRun } from "@/app/api/workspaces/[id]/modules/[module]/ai/runs/route";
import { GET as proposals } from "@/app/api/workspaces/[id]/modules/[module]/proposals/route";
import { GET as usage } from "@/app/api/usage/route";

// What the routes add to the run manager (see ai-runs.test.ts): the window that builds, the shapes
// of their inputs, and answers a screen can read. No run starts here.

let home: string;
let workspace: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-ai-routes-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("PORT", "3000");
  const made = await createWorkspace(home, "Line A");
  workspace = made.id;
  await addModule(made.path, "Infeed");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const ADDRESS = "http://127.0.0.1:3000";
const request = (method: string, body?: unknown, query = "") =>
  new Request(`${ADDRESS}/api/x${query}`, {
    method,
    headers: { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const run = crypto.randomUUID();
const params = () => ({ params: Promise.resolve({ id: workspace, module: "infeed" }) });
const runParams = () => ({ params: Promise.resolve({ id: workspace, module: "infeed", run }) });

it("lets only the window that builds start, answer or stop a run", async () => {
  const window = crypto.randomUUID();
  for (const answered of [
    await startRun(request("POST", { window, message: "", find: true }), params()),
    await answer(request("POST", { window, id: "q1", answer: "25 mm" }), runParams()),
    await stop(request("DELETE", { window }), runParams()),
  ]) {
    expect(answered.status).toBe(409);
    expect((await answered.json()).error.code).toBe("NOT_BUILDING");
  }
});

it("refuses a start without a window, or with a message too long to be one", async () => {
  expect((await startRun(request("POST", { message: "", find: true }), params())).status).toBe(400);
  expect((await startRun(request("POST", { window: crypto.randomUUID(), message: "x".repeat(2001) }), params())).status).toBe(400);
});

it("says there is no run, no chat and no proposal yet, and usage of nothing", async () => {
  expect(await (await current(request("GET", undefined, "?after=0"), params())).json()).toEqual({ run: null, events: [], next: 0 });
  expect(await (await chats(request("GET"), params())).json()).toEqual([]);
  expect(await (await proposals(request("GET"), params())).json()).toEqual([]);
  const summary = await (await usage(request("GET"), { params: Promise.resolve({}) })).json();
  expect(summary).toMatchObject({ today: { runs: 0, usd: 0 }, recent: [], limit: null });

  const missing = await chat(request("GET"), runParams());
  expect(missing.status).toBe(409);
  expect((await missing.json()).error.code).toBe("CHAT_NOT_FOUND");
});
