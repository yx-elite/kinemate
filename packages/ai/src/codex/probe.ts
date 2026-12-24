import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stopProgram } from "@kinemate/programs";
import { type AiModel, AiModels, RunEffort, RunModel, type Tokens } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ProbeTimeout } from "../acp/probe.ts";
import { isObject, stderrLine } from "../program-lines.ts";
import { type CodexPeer, initialize, openCodex } from "./connection.ts";
import { CODEX, keepRefreshedSignIn, type PreparedHome, prepareHome } from "./home.ts";
import { codexPlan } from "./plan-usage.ts";
import { failedEnding, tokensOf } from "./reader.ts";
import { answerCodex, type CodexAccount, codexEnvironment } from "./run.ts";

/** A short-lived app server, with what it said, and a way to ask it one question. */
export type Probe = {
  peer: CodexPeer;
  /** Codex's version, from its answer to `initialize`. */
  version?: string;
  prepared: PreparedHome;
  /**
   * Asks one question in a thread that isn't kept, and gives what was said, or how the turn failed,
   * with the model that answered and the tokens it used, when Codex said them.
   */
  ask(text: string): Promise<{ said: string; failed?: { end: string; message?: string }; model?: string; tokens?: Tokens }>;
};

/** Where a Codex gets its sign-in and provider: your own Codex folder, and your saved OpenAI API key when there is one. */
export type CodexWay = { yourHome: string; apiKey?: string };

/**
 * Starts Codex's app server in a new, empty temporary folder with a Codex folder of its own, made
 * the way a run makes it (`prepareHome`), and runs `work` with it. Opening the server, reading the
 * account, the models and the limits ask the AI nothing. Afterwards it ends Codex and deletes the
 * folder, also when `work` fails or Codex hangs past `timeoutMs`.
 */
export async function withCodex<T>(program: string, { yourHome, apiKey }: CodexWay, timeoutMs: number, work: (probe: Probe) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-codex-"));
  let peer: CodexPeer | undefined;
  let prepared: PreparedHome | undefined;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new ProbeTimeout(CODEX, Math.round(timeoutMs / 1000))), timeoutMs)));
  let listen: (method: string, params: Record<string, unknown>) => void = () => {};
  let closed = false;
  try {
    const run = async () => {
      const home = await prepareHome(yourHome, path.join(folder, "home"), apiKey);
      if (closed) {
        // Too late: the time ran out and the folder was deleted. Never start Codex, and take your sign-in away again.
        await rm(folder, { recursive: true, force: true });
        throw new ProbeTimeout(CODEX, Math.round(timeoutMs / 1000));
      }
      prepared = home;
      peer = openCodex(program, { cwd: folder, env: codexEnvironment(prepared) }, {
        notification: (method, params) => listen(method, params),
        // No tools in a probe: anything asked is refused.
        request: (method, params) => answerCodex(method, params, { aborted: () => false, permit: async () => false }),
      });
      const version = await initialize(peer);
      const live = peer;
      const ask: Probe["ask"] = async (text) => {
        const thread = await live.request<{ thread: { id: string }; model?: string }>("thread/start", { cwd: folder, approvalPolicy: "on-request", sandbox: "read-only", ephemeral: true });
        let said = "";
        let failed: { end: string; message?: string } | undefined;
        // A new thread counts only this question's tokens.
        let tokens: Tokens | undefined;
        const done = new Promise<void>((resolve) => {
          listen = (method, params) => {
            if (params.threadId !== thread.thread.id) return;
            if (method === "item/agentMessage/delta" && typeof params.delta === "string") said += params.delta;
            if (method === "thread/tokenUsage/updated" && isObject(params.tokenUsage) && isObject(params.tokenUsage.total)) tokens = tokensOf(params.tokenUsage.total);
            if (method === "turn/completed" && isObject(params.turn)) {
              if (params.turn.status !== "completed") failed = isObject(params.turn.error) ? failedEnding(params.turn.error) : { end: "failed", message: String(params.turn.status) };
              resolve();
            }
          };
        });
        await live.request("turn/start", { threadId: thread.thread.id, input: [{ type: "text", text, text_elements: [] }], effort: "low" });
        // A Codex that ends mid-turn never says the turn ended: say why it ended instead of waiting out the time.
        const ended = live.exited.then(() => Promise.reject(new Error(stderrLine(live.stderr()) || t("ai.problems.ended", { program: CODEX }))));
        await Promise.race([done, ended]);
        return { said, ...(failed && { failed }), ...(thread.model && { model: thread.model }), ...(tokens && { tokens }) };
      };
      return work({ peer: live, ...(version && { version }), prepared, ask });
    };
    return await Promise.race([run(), timeout]);
  } finally {
    closed = true;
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
