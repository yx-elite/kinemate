import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { InitializeResponse, NewSessionResponse, PromptResponse } from "@agentclientprotocol/sdk/unstable";
import { runProgram, stopProgram } from "@kinemate/programs";
import { t } from "@kinemate/words";
import { type AcpPeer, initializeParams, isObject, openAcp } from "./connection.ts";
import type { AcpProgram } from "./programs.ts";
import { acpEnvironment } from "./run.ts";
import { KINEMATE_VERSION, launchArgs, placeSettings } from "./session.ts";

/** A session the probe opened, with what the program said, and a way to ask it one question. */
export type Probe = {
  peer: AcpPeer;
  initialized: InitializeResponse;
  session: NewSessionResponse;
  /**
   * Sends one message and gives the reason the turn ended and what was said, with the tokens the
   * turn used (ACP's `usage`), the session's cost in US dollars and the answer's `_meta`, when the
   * program said them.
   */
  ask(text: string): Promise<{ stopReason: string; said: string; usage?: Record<string, unknown>; usd?: number; meta?: unknown }>;
};

/** The probe ran out of time: the program didn't answer. */
export class ProbeTimeout extends Error {
  constructor(name: string, seconds: number) {
    super(t("ai.problems.noAnswerWithin", { program: name, seconds }));
    this.name = "ProbeTimeout";
  }
}

/** No one is signed in: the program printed its sign-in address instead of answering. */
export class ProbeSignedOut extends Error {
  constructor(spec: AcpProgram) {
    super(t("ai.problems.signedOut", { program: spec.name }));
    this.name = "ProbeSignedOut";
  }
}

/**
 * Starts the program in a new, empty temporary folder, opens a session there with no tools at all,
 * and runs `work` with it. Opening a session asks the AI nothing. Afterwards it closes the session
 * when the program can, ends the program and deletes the folder, also when `work` fails or the
 * program hangs past `timeoutMs`.
 */
export async function withProbe<T>(spec: AcpProgram, program: string, apiKey: string | undefined, timeoutMs: number, work: (probe: Probe) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-acp-"));
  let peer: AcpPeer | undefined;
  let signedOut: (error: Error) => void = () => {};
  const signedOutLine = new Promise<never>((_, reject) => (signedOut = reject));
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new ProbeTimeout(spec.name, Math.round(timeoutMs / 1000))), timeoutMs)));
  let said = "";
  let usd: number | undefined;
  let sessionId: string | undefined;
  try {
    const run = async () => {
      await placeSettings(spec, folder, !!apiKey);
      peer = openAcp(program, await launchArgs(spec, folder, apiKey), { cwd: folder, env: acpEnvironment(spec, apiKey) }, {
        update(params) {
          const update = isObject(params.update) ? params.update : {};
          const content = isObject(update.content) ? update.content : {};
          if (params.sessionId === sessionId && update.sessionUpdate === "agent_message_chunk" && typeof content.text === "string") said += content.text;
          const cost = isObject(update.cost) ? update.cost : {};
          if (params.sessionId === sessionId && update.sessionUpdate === "usage_update" && cost.currency === "USD" && typeof cost.amount === "number") usd = cost.amount;
        },
        // No tools in a probe: anything asked is refused.
        permission: async () => ({ outcome: { outcome: "cancelled" } }),
        otherLine(line) {
          if (spec.signedOutLine?.test(line)) signedOut(new ProbeSignedOut(spec));
        },
      });
      const { agent } = peer;
      const initialized = await agent.request<InitializeResponse>("initialize", initializeParams(KINEMATE_VERSION));
      const session = await agent.request<NewSessionResponse>("session/new", { cwd: folder, mcpServers: [] });
      sessionId = session.sessionId;
      const ask = async (text: string) => {
        said = "";
        const response = await agent.request<PromptResponse>("session/prompt", { sessionId: session.sessionId, prompt: [{ type: "text", text }] });
        await new Promise((resolve) => setImmediate(resolve));
        return { stopReason: response.stopReason, said, ...(isObject(response.usage) && { usage: response.usage }), ...(usd !== undefined && { usd }), ...(response._meta && { meta: response._meta }) };
      };
      try {
        return await work({ peer, initialized, session, ask });
      } finally {
        if (isObject(initialized.agentCapabilities?.sessionCapabilities?.close)) await agent.request<unknown>("session/close", { sessionId: session.sessionId }).catch(() => {});
      }
    };
    return await Promise.race([run(), signedOutLine, timeout]);
  } finally {
    clearTimeout(timer);
    await stopProgram(peer?.child).catch(() => {});
    // A probe leaves no session in the program's own history.
    if (sessionId) await forgetAcpSession(spec, program, sessionId);
    await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

/** Deletes one of the program's sessions, when it can. A session that is already gone is fine. */
export async function forgetAcpSession(spec: AcpProgram, program: string, session: string): Promise<void> {
  if (!spec.forgetArgs || !/^[\w-]+$/.test(session)) return;
  await runProgram(program, spec.forgetArgs(session), { env: acpEnvironment(spec), timeoutMs: 15_000 }).catch(() => {});
}
