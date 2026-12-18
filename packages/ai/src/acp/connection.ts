import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { type AnyMessage, type ClientContext, client, PROTOCOL_VERSION, RequestError } from "@agentclientprotocol/sdk/unstable";
import { commandFor } from "@kinemate/programs";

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

/** How much of its standard error is kept. */
const STDERR_KEEP = 8000;

/**
 * Starts `program` without a shell, in its own process group on macOS and Linux so `stopProgram`
 * ends whatever it starts, such as the tool box, and talks ACP with it through the official
 * library. Each line it writes is one JSON-RPC frame; any other line goes to `otherLine`. Requests
 * other than `session/request_permission` are refused: Kinemate offers the program no files and
 * no terminal.
 */
export function openAcp(program: string, args: readonly string[], options: { cwd: string; env: Record<string, string | undefined> }, handlers: AcpHandlers): AcpPeer {
  const command = commandFor(program, args);
  // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
  const child = spawn(command.file, command.args, { cwd: options.cwd, env: options.env as NodeJS.ProcessEnv, stdio: "pipe", detached: process.platform !== "win32", windowsHide: true });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr = (stderr + text).slice(-STDERR_KEEP)));
  // A program that is gone can't take more input; the run says so through its ending.
  child.stdin.on("error", () => {});
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => child.once("close", (code, signal) => resolve({ code, signal })));
  child.once("error", (error) => (stderr += `\n${error.message}`));

  const readable = new ReadableStream<AnyMessage>({
    start(controller) {
      // crlfDelay: a Windows line ending "\r\n" ends one line, never two.
      const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
      lines.on("line", (line) => {
        if (!line.trim()) return;
        let frame: unknown;
        try {
          frame = JSON.parse(line);
        } catch {
          return handlers.otherLine?.(line);
        }
        if (!frame || typeof frame !== "object" || Array.isArray(frame)) return handlers.otherLine?.(line);
        handlers.frame?.("receive", frame);
        controller.enqueue(frame as AnyMessage);
      });
      lines.on("close", () => {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      });
    },
  });
  const writable = new WritableStream<AnyMessage>({
    write(frame) {
      handlers.frame?.("send", frame);
      if (child.stdin.writable) child.stdin.write(`${JSON.stringify(frame)}\n`);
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
  void exited.then(() => connection.close(new Error(stderrLine(stderr) || "The program ended.")));
  return { agent: connection.agent, child, exited, stderr: () => stderr };
}

/** The last line a program wrote on its standard error that says something. */
export function stderrLine(stderr: string): string {
  return (
    stderr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
