import type { ChildProcess } from "node:child_process";
import { t } from "@kinemate/words";
import { isObject, startWithLines, stderrLine } from "../program-lines.ts";
import { CODEX } from "./home.ts";

// Codex's app server speaks JSON-RPC over its standard input and output, one frame per line, without
// the "jsonrpc" field. A frame with `method` and `id` is a request, with `method` only a
// notification, with `id` only an answer.

/** Which way a frame went: Kinemate sent it, or Codex did. */
export type Direction = "send" | "receive";

/** An error answer from Codex, with its code. */
export class CodexError extends Error {
  readonly code: number;
  readonly data: unknown;
  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = "CodexError";
    this.code = code;
    this.data = data;
  }
}

/** What Codex sends that Kinemate reads or answers. */
export type CodexHandlers = {
  notification(method: string, params: Record<string, unknown>): void;
  /** A request of Codex's: gives the answer's result, or throws a `CodexError` for an error answer. */
  request(method: string, params: Record<string, unknown>, id: string | number): Promise<unknown>;
  /** Every frame both ways, for a recording. */
  frame?(direction: Direction, frame: unknown): void;
};

/** Codex's app server, as Kinemate started it. */
export type CodexPeer = {
  child: ChildProcess;
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  stderr(): string;
  /** Calls one of Codex's methods and waits for its answer. */
  request<T>(method: string, params: unknown): Promise<T>;
  /** Tells Codex something that needs no answer. */
  notify(method: string, params?: unknown): void;
};

/** What starts Codex's app server. */
export const APP_SERVER_ARGS = ["app-server"];

/**
 * Starts `codex app-server` without a shell (`startWithLines`) and talks with it. A request still
 * waiting when Codex ends is refused with the last line Codex wrote on its standard error.
 */
export function openCodex(program: string, options: { cwd: string; env: Record<string, string | undefined> }, handlers: CodexHandlers): CodexPeer {
  let next = 0;
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  const send = (frame: Record<string, unknown>) => {
    handlers.frame?.("send", frame);
    started.write(JSON.stringify(frame));
  };
  const answer = async (id: string | number, method: string, params: Record<string, unknown>) => {
    try {
      send({ id, result: await handlers.request(method, params, id) });
    } catch (error) {
      const code = error instanceof CodexError ? error.code : -32603;
      send({ id, error: { code, message: error instanceof Error ? error.message : String(error) } });
    }
  };
  const started = startWithLines(
    program,
    APP_SERVER_ARGS,
    options,
    (line) => {
      let frame: unknown;
      try {
        frame = JSON.parse(line);
      } catch {
        return;
      }
      if (!isObject(frame)) return;
      handlers.frame?.("receive", frame);
      const method = typeof frame.method === "string" ? frame.method : undefined;
      const params = isObject(frame.params) ? frame.params : {};
      const id = typeof frame.id === "number" || typeof frame.id === "string" ? frame.id : undefined;
      if (method && id !== undefined) return void answer(id, method, params);
      if (method) return handlers.notification(method, params);
      const asked = typeof id === "number" ? waiting.get(id) : undefined;
      if (!asked || typeof id !== "number") return;
      waiting.delete(id);
      if (isObject(frame.error)) asked.reject(new CodexError(typeof frame.error.code === "number" ? frame.error.code : -32603, String(frame.error.message ?? t("ai.problems.refusedRequest", { program: CODEX })), frame.error.data));
      else asked.resolve(frame.result);
    },
    () => {},
  );
  void started.exited.then(() => {
    const said = new Error(stderrLine(started.stderr()) || t("ai.problems.ended", { program: CODEX }));
    for (const asked of waiting.values()) asked.reject(said);
    waiting.clear();
  });
  return {
    child: started.child,
    exited: started.exited,
    stderr: started.stderr,
    request<T>(method: string, params: unknown) {
      const id = next++;
      const answered = new Promise<T>((resolve, reject) => waiting.set(id, { resolve: resolve as (value: unknown) => void, reject }));
      send({ id, method, params });
      return answered;
    },
    notify: (method, params) => send(params === undefined ? { method } : { method, params }),
  };
}

/** Kinemate's version, as it introduces itself in `initialize`. */
export const KINEMATE_VERSION = "0.1.0";

/** The `initialize` request Kinemate sends. No experimental methods, and no attestation. */
export function initializeParams(version = KINEMATE_VERSION) {
  return { clientInfo: { name: "kinemate", title: "Kinemate", version }, capabilities: { experimentalApi: false, requestAttestation: false } };
}

/** Introduces Kinemate, as Codex wants before anything else, and gives Codex's version from its answer. */
export async function initialize(peer: CodexPeer): Promise<string | undefined> {
  const answer = await peer.request<{ userAgent?: unknown }>("initialize", initializeParams());
  peer.notify("initialized");
  return typeof answer?.userAgent === "string" ? /\/(\d+\.\d+\.\d+)/.exec(answer.userAgent)?.[1] : undefined;
}
