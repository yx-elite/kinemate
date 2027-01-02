import path from "node:path";
import { USUAL_SHARE } from "@kinemate/schema";

// Only tests use this file: every route that can change a module, asked as a window of this helper asks it.

export const ADDRESS = "http://127.0.0.1:3000";
export const ROUTES = path.join(import.meta.dirname, "..", "app", "api", "workspaces", "[id]", "modules", "[module]");
export const window = crypto.randomUUID();
const RUN = crypto.randomUUID();

type Method = "POST" | "DELETE" | "PATCH" | "PUT";
/** One way to change a module. `file`: the body is that file, and the rest goes into the address. `quiet`: it has nothing to refuse, because it writes nothing into the module. */
export type Way = { route: string; method: Method; send?: object; file?: string; quiet?: true; revision?: string };

const run = { hint: "", model: "a-model", effort: "medium" };
const everything = { version: null, opens: null, leaveOut: [], choices: USUAL_SHARE };
/** Every one of them: a test in `newer-module.test.ts` fails when a route is missing here. */
export const WAYS: Way[] = [
  { route: "", method: "POST", send: { seen: "Infeed", name: "Outfeed" } },
  { route: "", method: "DELETE" },
  { route: "lock", method: "POST", send: { action: "take" } },
  { route: "lock", method: "POST", send: { action: "take-over" } },
  { route: "lock", method: "POST", send: { action: "stop" }, quiet: true },
  { route: "motion", method: "POST", send: { on: "x", changes: [{ change: "target", target: 4 }] } },
  { route: "motion", method: "POST", send: { on: "x", accept: "p001" } },
  { route: "motion", method: "POST", send: { on: "x", cycle: "c2", changes: [{ change: "target", target: 4 }] } },
  { route: "motion", method: "POST", send: { on: "x", cycle: "c3", accept: "p002" } },
  { route: "cycles", method: "POST", send: { changes: [{ change: "name", id: "c1", name: "Usual" }] } },
  { route: "cycles", method: "POST", send: { changes: [{ change: "place", id: "c1", at: 2 }] } },
  { route: "cycles", method: "POST", send: { changes: [{ change: "add", at: 1, cycle: { id: "c4", name: "Cleaning", steps: [] } }] } },
  { route: "cycles", method: "POST", send: { changes: [{ change: "remove", id: "c1" }] } },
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
  { route: "ai/runs/[run]/waiting", method: "POST", send: { do: "send", ids: [RUN] } },
  { route: "ai/runs/[run]/waiting", method: "POST", send: { do: "remove", id: RUN }, quiet: true },
  { route: "ai/chats/[run]", method: "POST" },
  { route: "ai/chats/[run]", method: "DELETE", quiet: true },
  { route: "ai/chats/[run]/rewind", method: "POST", send: { how: { turn: 0, keepsChat: true } } },
  { route: "ai/chats/[run]/undo", method: "POST" },
  { route: "ai/looked", method: "POST", quiet: true },
  { route: "share", method: "POST", send: { ...everything, name: "Mine" } },
  { route: "share/size", method: "POST", send: everything },
  { route: "share/preview", method: "POST", send: everything },
  { route: "share/video", method: "POST", send: { name: "Mine" }, file: "film" },
  { route: "make/say", method: "POST", send: { message: "A table", pictures: [], options: { auto: true, builders: 1 } } },
  { route: "make/do", method: "POST", send: { work: { do: "sizes", sizes: { width: 400 } } } },
  { route: "change/say", method: "POST", send: { message: "A wider box", pictures: [], options: { auto: true, builders: 1 } } },
  { route: "change/do", method: "POST", send: { work: { do: "approve" } } },
  { route: "show", method: "POST", quiet: true },
];
/** A way as a row of `it.each`. */
export const named = (way: Way) => [`${way.method} ${way.route || "module"} ${JSON.stringify(way.send ?? {})}`, way] as const;

export const headers = { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" };
/** The address of the module Infeed of `workspace`, and of everything in it a way may ask for. */
export const paramsOf = (workspace: string, revision = "rev01") => ({ params: Promise.resolve({ id: workspace, module: "infeed", revision, version: "v001", run: RUN }) });

/** Does one change to the module Infeed of `workspace`, and says how it was answered. */
export async function changeIn(workspace: string, { route, method, send = {}, file, revision }: Way): Promise<{ status: number; code?: string }> {
  const handler = (await import(path.join(ROUTES, route, "route.ts")))[method];
  const asked = { window, ...send };
  const request = file === undefined ? new Request(`${ADDRESS}/api/x`, { method, headers, body: JSON.stringify(asked) }) : new Request(`${ADDRESS}/api/x?${new URLSearchParams(asked)}`, { method, headers, body: file });
  const answer: Response = await handler(request, paramsOf(workspace, revision));
  return { status: answer.status, code: (await answer.json())?.error?.code };
}
