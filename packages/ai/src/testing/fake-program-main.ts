// The body of every fake program `writeFakeProgram` writes. Plain Node runs it, without a build, so
// it imports nothing but Node itself and the transcript player, and the MCP client only once a
// transcript calls a tool.
import { appendFileSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { matchFrame, readTranscript, Replayer, TranscriptMismatch } from "./transcript.ts";

/**
 * What a fake program does when its arguments fit `args` (any arguments when left out): print
 * `stdout` and `stderr` and end with `exit`, never end (`hang`), or play the program's side of the
 * transcript in the file `transcript` over its input and output, one JSON frame per line.
 * `workspace` fills `<workspace>` in that transcript.
 */
export type FakeAnswer = { args?: unknown[]; stdout?: string; stderr?: string; exit?: number; hang?: boolean; transcript?: string; workspace?: string };

/** The side file next to the program: its answers, the environment it adds to its own, and where it writes things down. */
export type FakeSettings = { answers: FakeAnswer[]; env?: Record<string, string>; calls: string; mismatch: string; used: string; tools: string };

/** Runs the fake program by the side file `settingsFile`. */
export async function runFake(settingsFile: URL): Promise<void> {
  const settings = JSON.parse(readFileSync(settingsFile, "utf8")) as FakeSettings;
  Object.assign(process.env, settings.env);
  const args = process.argv.slice(2);
  appendFileSync(settings.calls, `${JSON.stringify({ args, cwd: process.cwd(), env: process.env, pid: process.pid })}\n`);
  const answer = settings.answers.find((answer) => answer.args === undefined || matchFrame(answer.args, args));
  if (!answer) {
    process.stderr.write(`The fake program has no answer for: ${args.join(" ")}\n`);
    process.exitCode = 2;
    return;
  }
  if (answer.stdout) process.stdout.write(answer.stdout);
  if (answer.stderr) process.stderr.write(answer.stderr);
  if (answer.hang) return void setInterval(() => {}, 60_000);
  // Every way out sets the exit code and lets Node end by itself, once all output is written: a
  // forced exit can cut a long last line short on a pipe.
  process.exitCode = answer.transcript ? await play(settings, answer.transcript, answer.workspace) : (answer.exit ?? 0);
}

/** Plays the program's side of a transcript, writes down how far it got and any mismatch, and gives its exit code. */
async function play(settings: FakeSettings, file: string, workspace: string | undefined): Promise<number> {
  const replayer = new Replayer(readTranscript(readFileSync(file, "utf8")), workspace);
  // Written beside, then moved in place, so a program stopped while it writes never leaves half a file.
  const used = () => {
    writeFileSync(`${settings.used}.part`, JSON.stringify(replayer.used()));
    renameSync(`${settings.used}.part`, settings.used);
  };
  const input = linesFromKinemate();
  const toolbox = new Toolbox(settings.tools);
  try {
    used();
    for (;;) {
      const step = replayer.next();
      for (const { frame, afterMs } of step.receive) {
        if (afterMs > 0) await new Promise((resolve) => setTimeout(resolve, afterMs));
        process.stdout.write(`${JSON.stringify(frame)}\n`);
        used();
      }
      if (step.then === "exit") return step.status ?? 0;
      if (step.tool) {
        await toolbox.call(step.tool.name, step.tool.args);
        used();
        continue;
      }
      // Waits for Kinemate's next frame. Once all is said, a closed input ends it as a program does,
      // and any frame still sent doesn't fit.
      const line = await input.next();
      if (line.done) return 0;
      try {
        const frame = JSON.parse(line.value) as unknown;
        replayer.send(frame);
        toolbox.heard(frame);
        used();
      } catch (error) {
        const mismatch = error instanceof TranscriptMismatch ? error : new TranscriptMismatch(replayer.used().used, "(not JSON)", null, line.value);
        writeFileSync(settings.mismatch, JSON.stringify({ cursor: mismatch.cursor, label: mismatch.label, expected: mismatch.expected, actual: mismatch.actual, message: mismatch.message }));
        process.stderr.write(`${mismatch.message}\n`);
        return 1;
      }
    }
  } finally {
    // Let go of the input, so Node can end while Kinemate still holds it open.
    process.stdin.destroy();
    await toolbox.close();
  }
}

/** What Kinemate sends, one frame per line. As in the real programs, only "\n" ends a line. */
async function* linesFromKinemate(): AsyncGenerator<string, undefined> {
  let rest = "";
  for await (const text of process.stdin.setEncoding("utf8")) {
    const lines = `${rest}${text}`.split("\n");
    rest = lines.pop() ?? "";
    yield* lines;
  }
}

/** One MCP server as an ACP client sends it (`mcpServers` of `session/new`). */
type StdioServer = { name: string; command: string; args: string[]; env?: { name: string; value: string }[] };
type McpClient = { callTool(params: { name: string; arguments: Record<string, unknown> }, schema?: undefined, options?: { timeout: number }): Promise<unknown>; close(): Promise<void> };

/**
 * The tool box, as a program starts it: from the last `mcpServers` Kinemate sent, on its first use,
 * over the MCP SDK's own client. A tool's answer is not checked: the transcript says what comes next.
 * Each call is written down in the file `record`, with whether the tool box refused it.
 */
class Toolbox {
  private server?: StdioServer;
  private client?: McpClient;
  private readonly record: string;

  constructor(record: string) {
    this.record = record;
  }

  /** Keeps the MCP server in a frame Kinemate sent, if it holds one. */
  heard(frame: unknown): void {
    const params = frame && typeof frame === "object" ? (frame as { params?: { mcpServers?: unknown; config?: Record<string, unknown> } }).params : undefined;
    const servers = Array.isArray(params?.mcpServers) ? (params.mcpServers as StdioServer[]) : [];
    if (servers[0]) this.server = servers[0];
    // Codex takes it in the thread's settings, as `mcp_servers.<name>`, with its environment as an object.
    const codex = Object.entries(params?.config ?? {}).find(([key]) => key.startsWith("mcp_servers."));
    if (codex) {
      const server = codex[1] as { command: string; args: string[]; env?: Record<string, string> };
      this.server = { name: codex[0].slice("mcp_servers.".length), command: server.command, args: server.args, env: Object.entries(server.env ?? {}).map(([name, value]) => ({ name, value })) };
    }
  }

  async call(name: string, args: Record<string, unknown>): Promise<void> {
    if (!this.client) {
      if (!this.server) throw new Error("The transcript calls a tool, but Kinemate sent no MCP server.");
      const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
      const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
      const env = Object.fromEntries([...Object.entries(process.env), ...(this.server.env ?? []).map(({ name, value }) => [name, value])].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
      const client = new Client({ name: "fake-acp-program", version: "1.0.0" });
      await client.connect(new StdioClientTransport({ command: this.server.command, args: this.server.args, env, stderr: "inherit" }));
      this.client = client as unknown as McpClient;
    }
    const answer = (await this.client.callTool({ name, arguments: args }, undefined, { timeout: 3_600_000 })) as { isError?: boolean };
    appendFileSync(this.record, `${JSON.stringify({ name, args, failed: answer.isError === true })}\n`);
  }

  async close(): Promise<void> {
    await this.client?.close().catch(() => {});
  }
}
