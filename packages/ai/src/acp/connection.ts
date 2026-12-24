import type { ChildProcess } from "node:child_process";
import { type AnyMessage, type ClientContext, client, PROTOCOL_VERSION, RequestError } from "@agentclientprotocol/sdk/unstable";
import { t } from "@kinemate/words";
import { isObject, startWithLines, stderrLine } from "../program-lines.ts";

/** Which way a frame went: Kinemate sent it, or the program did. */
export type Direction = "send" | "receive";

/** What the program sends that Kinemate answers or reads. The params are as the program sent them. */
export type AcpHandlers = {
  /** A `session/update`. */
  update(params: Record<string, unknown>): void;
  /** A `session/request_permission`: gives the answer's result. */
  permission(params: Record<string, unknown>): Promise<unknown>;
  /** A line on its output that isn't ACP, such as a sign-in address. */
  otherLine?(line: string): void;
  /** Every frame both ways, for a recording. */
  frame?(direction: Direction, frame: unknown): void;
};

/** A program that speaks ACP over its standard input and output, as Kinemate started it. */
export type AcpPeer = {
  /** Calls the program's ACP methods. */
  agent: ClientContext;
  child: ChildProcess;
  /** Settles once the program has ended. */
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  /** The last lines it wrote on its standard error, for a message when it fails. */
  stderr(): string;
};

/** What Kinemate says it can do in `initialize`: no files and no terminal of its own, so the program does nothing on this computer through Kinemate. */
export const CLIENT_CAPABILITIES = { fs: { readTextFile: false, writeTextFile: false }, terminal: false };

/** The `initialize` request Kinemate sends. */
export function initializeParams(version: string) {
  return { protocolVersion: PROTOCOL_VERSION, clientCapabilities: CLIENT_CAPABILITIES, clientInfo: { name: "kinemate", title: "Kinemate", version } };
}

/**
 * Starts `program` without a shell (`startWithLines`) and talks ACP with it through the official
 * library. Each line it writes is one JSON-RPC frame; any other line goes to `otherLine`. Requests
 * other than `session/request_permission` are refused: Kinemate offers the program no files and
 * no terminal.
 */
export function openAcp(program: string, args: readonly string[], options: { cwd: string; env: Record<string, string | undefined> }, handlers: AcpHandlers): AcpPeer {
  let controller: ReadableStreamDefaultController<AnyMessage> | undefined;
  const readable = new ReadableStream<AnyMessage>({ start: (made) => void (controller = made) });
  const started = startWithLines(
    program,
    args,
    options,
    (line) => {
      let frame: unknown;
      try {
        frame = JSON.parse(line);
      } catch {
        return handlers.otherLine?.(line);
      }
      if (!isObject(frame)) return handlers.otherLine?.(line);
      handlers.frame?.("receive", frame);
      controller?.enqueue(frame as AnyMessage);
    },
    () => {
      try {
        controller?.close();
      } catch {
        // Already closed.
      }
    },
  );
  const { child, exited, stderr } = started;
  const writable = new WritableStream<AnyMessage>({
    write(frame) {
      handlers.frame?.("send", frame);
      started.write(JSON.stringify(frame));
    },
  });

  const connection = client({ name: "kinemate" })
    .onNotification("*", ({ method, params }) => {
      if (method === "session/update" && isObject(params)) handlers.update(params);
    })
    .onRequest("*", async ({ method, params }) => {
      if (method === "session/request_permission" && isObject(params)) return handlers.permission(params);
      throw RequestError.methodNotFound(method);
    })
    .connect({ readable, writable });
  void exited.then(() => connection.close(new Error(stderrLine(stderr()) || t("ai.problems.programEnded"))));
  return { agent: connection.agent, child, exited, stderr };
}

export { isObject, stderrLine } from "../program-lines.ts";
