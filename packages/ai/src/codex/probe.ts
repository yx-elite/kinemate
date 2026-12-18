import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stopProgram } from "@kinemate/programs";
import { type AiModel, AiModels, RunEffort, RunModel } from "@kinemate/schema";
import { isObject } from "../program-lines.ts";
import { type CodexPeer, initialize, openCodex } from "./connection.ts";
import { keepRefreshedSignIn, type PreparedHome, prepareHome } from "./home.ts";
import { codexPlan } from "./plan-usage.ts";
import { failedEnding } from "./reader.ts";
import { type CodexAccount, codexEnvironment } from "./run.ts";

/** The probe ran out of time: Codex didn't answer. */
export class ProbeTimeout extends Error {
  constructor(seconds: number) {
    super(`Codex didn't answer within ${seconds} s.`);
    this.name = "ProbeTimeout";
  }
}

/** A short-lived app server, with what it said, and a way to ask it one question. */
export type Probe = {
  peer: CodexPeer;
  /** Codex's version, from its answer to `initialize`. */
  version?: string;
  prepared: PreparedHome;
  /** Asks one question in a thread that isn't kept, and gives what was said, or how the turn failed. */
  ask(text: string): Promise<{ said: string; failed?: { end: string; message?: string } }>;
};

/**
 * Starts Codex's app server in a new, empty temporary folder with a Codex folder of its own, made
 * the way a run makes it (`prepareHome`), and runs `work` with it. Opening the server, reading the
 * account, the models and the limits ask the AI nothing. Afterwards it ends Codex and deletes the
 * folder, also when `work` fails or Codex hangs past `timeoutMs`.
 */
export async function withCodex<T>(program: string, yourHome: string, timeoutMs: number, work: (probe: Probe) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-codex-"));
  let peer: CodexPeer | undefined;
  let prepared: PreparedHome | undefined;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new ProbeTimeout(Math.round(timeoutMs / 1000))), timeoutMs)));
  let listen: (method: string, params: Record<string, unknown>) => void = () => {};
  try {
    const run = async () => {
      prepared = await prepareHome(yourHome, path.join(folder, "home"));
      peer = openCodex(program, { cwd: folder, env: codexEnvironment(prepared.home) }, {
        notification: (method, params) => listen(method, params),
        // No tools in a probe: anything asked is refused.
        request: async (method) => (method === "mcpServer/elicitation/request" ? { action: "decline", content: null, _meta: null } : { decision: "decline" }),
      });
      const version = await initialize(peer);
      const live = peer;
      const ask: Probe["ask"] = async (text) => {
        const thread = await live.request<{ thread: { id: string } }>("thread/start", { cwd: folder, approvalPolicy: "on-request", sandbox: "read-only", ephemeral: true });
        let said = "";
        let failed: { end: string; message?: string } | undefined;
        const done = new Promise<void>((resolve) => {
          listen = (method, params) => {
            if (params.threadId !== thread.thread.id) return;
            if (method === "item/agentMessage/delta" && typeof params.delta === "string") said += params.delta;
            if (method === "turn/completed" && isObject(params.turn)) {
              if (params.turn.status !== "completed") failed = isObject(params.turn.error) ? failedEnding(params.turn.error) : { end: "failed", message: String(params.turn.status) };
              resolve();
            }
          };
        });
        await live.request("turn/start", { threadId: thread.thread.id, input: [{ type: "text", text, text_elements: [] }], effort: "low" });
        await done;
        return { said, ...(failed && { failed }) };
      };
      return work({ peer: live, ...(version && { version }), prepared, ask });
    };
    return await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
    await stopProgram(peer?.child).catch(() => {});
    if (prepared) await keepRefreshedSignIn(yourHome, prepared).catch(() => {});
    await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

/** Codex's answer to `account/read`. */
export type AccountAnswer = { account?: { type?: string; email?: string | null; planType?: string | null } | null; requiresOpenaiAuth?: boolean };

/** How Codex reaches the AI, by its answer to `account/read`, and the account's email when it has one. */
export function accountOf(answer: AccountAnswer | null | undefined): { account: CodexAccount; email?: string; planType?: string } {
  const account = answer?.account;
  if (account?.type === "chatgpt") return { account: "chatgpt", ...(account.email && { email: account.email }), ...(account.planType && { planType: account.planType }) };
  if (account?.type === "apiKey") return { account: "api-key" };
  // Another way of signing in Codex knows, or a provider of your own that needs no OpenAI sign-in.
  if (account || answer?.requiresOpenaiAuth === false) return { account: "provider" };
  return { account: "signed-out" };
}

/** Reads how Codex reaches the AI, without asking the AI anything. */
export const readAccount = (peer: CodexPeer) => peer.request<AccountAnswer>("account/read", { refreshToken: false }).then(accountOf);

/** One model in Codex's answer to `model/list`. Only the fields Kinemate reads. */
type ListedModel = { id?: string; model?: string; displayName?: string; description?: string; hidden?: boolean; supportedReasoningEfforts?: { reasoningEffort?: string }[] };

/** The models Codex offers, each with the efforts Kinemate knows, page by page. */
export async function readModels(peer: CodexPeer): Promise<AiModel[]> {
  const models: AiModel[] = [];
  let cursor: string | null | undefined;
  for (let page = 0; page < 10; page++) {
    const answer = await peer.request<{ data?: ListedModel[]; nextCursor?: string | null }>("model/list", { limit: 100, includeHidden: false, ...(cursor && { cursor }) });
    for (const model of answer?.data ?? []) {
      const id = model.model ?? model.id;
      if (!id || model.hidden || !RunModel.safeParse(id).success) continue;
      const efforts = (model.supportedReasoningEfforts ?? []).flatMap(({ reasoningEffort }) => RunEffort.safeParse(reasoningEffort).data ?? []);
      models.push({ id, name: model.displayName || id, about: model.description ?? "", efforts });
    }
    cursor = answer?.nextCursor;
    if (!cursor) break;
  }
  return AiModels.parse(models);
}

/** Your ChatGPT plan and its limits, or null when Codex doesn't run on one. */
export async function readCodexPlan(peer: CodexPeer, now = new Date()) {
  const { account, email } = await readAccount(peer);
  if (account !== "chatgpt") return null;
  return codexPlan(await peer.request<unknown>("account/rateLimits/read", {}), email, now);
}
