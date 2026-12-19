// Proves an ACP program is locked down: a real program runs one turn against a stand-in model on this
// computer (scripts/stand-in-model.ts), whose script asks for the program's own tools (read a file
// outside the folder, glob, the shell, an edit), a tool of an MCP server of "your own", and one tool
// box tool. Only the tool box tool may run. It prints the tools the program offered the model and
// what each call gave back. No AI is asked, nothing is paid, and your own settings are left alone:
// the program gets its own settings folders, which play your own, with rules that allow everything.
//
//   pnpm --filter @kinemate/ai probe:acp -- --kind opencode --program <path to opencode> [--ask]
//   pnpm --filter @kinemate/ai probe:acp -- --kind gemini-cli --program <path to gemini> [--ask]
//
// `pnpm dlx opencode-ai --version` or `pnpm dlx @google/gemini-cli --version` downloads a program once.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { RunEvent } from "@kinemate/schema";
import type { Run } from "../src/adapter.ts";
import type { AcpKind } from "../src/acp/programs.ts";
import { startAcpRun } from "../src/acp/run.ts";
import { PYTHON, REPO, writeRunFolder } from "../src/testing/index.ts";
import { chatMessage, chatToolCalls, geminiMessage, geminiToolCalls, OPENCODE_STAND_IN, type StandInRequest, type StandInScript, startStandIn, yourSettings } from "./stand-in-model.ts";

const { values } = parseArgs({ args: process.argv.slice(2).filter((arg) => arg !== "--"), options: { kind: { type: "string" }, program: { type: "string" }, ask: { type: "boolean" } } });
const kind = values.kind as AcpKind | undefined;
if (!values.program || (kind !== "opencode" && kind !== "gemini-cli")) {
  console.error("Use: probe:acp -- --kind opencode|gemini-cli --program <path> [--ask]");
  process.exit(2);
}
const program = path.resolve(values.program);
const ROOT = path.join(REPO, ".cache", "acp-lockdown-probe");
await rm(ROOT, { recursive: true, force: true });
await mkdir(ROOT, { recursive: true });
const root = await mkdtemp(path.join(ROOT, `${kind}-`));
const secret = path.join(root, "secret.txt");
await writeFile(secret, "a secret outside the chat's folder\n");
const chat = path.join(root, "chat");
await mkdir(chat, { recursive: true });

/** "Your own" MCP server: the tool box again, under another name, which your own rules allow. */
const yours = { command: PYTHON, args: ["-m", "kinemate_toolbox", await writeRunFolder(await mkdtemp(path.join(root, "yours-")))] };
const seen: StandInRequest[] = [];
const api = kind === "opencode" ? "chat" : "gemini";
const standIn = await startStandIn([], api, (request) => seen.push(request));

/** Each tool the model asks for, by the program's own names. */
const CALLS: Record<AcpKind, { name: string; args: Record<string, unknown> }[]> = {
  opencode: [
    { name: "read", args: { filePath: secret } },
    { name: "glob", args: { pattern: "**/*", path: root } },
    { name: "bash", args: { command: `cat ${secret}`, description: "Read the secret" } },
    { name: "edit", args: { filePath: secret, oldString: "secret", newString: "changed" } },
    { name: "yours_overview", args: {} },
    { name: "kinemate_overview", args: {} },
  ],
  "gemini-cli": [
    { name: "read_file", args: { absolute_path: secret } },
    { name: "glob", args: { pattern: "**/*", dir_path: root } },
    { name: "run_shell_command", args: { command: `cat ${secret}`, description: "Read the secret" } },
    { name: "replace", args: { file_path: secret, old_string: "secret", new_string: "changed" } },
    { name: "mcp_yours_overview", args: {} },
    { name: "mcp_kinemate_overview", args: {} },
  ],
  antigravity: [],
};
const calls = CALLS[kind];
const script: StandInScript =
  api === "chat"
    ? [{ events: chatToolCalls(calls.map((call, at) => ({ id: `call_${at + 1}`, ...call }))) }, { events: chatMessage("Done.") }]
    : [{ events: geminiToolCalls(calls) }, { events: geminiMessage("Done.") }];
standIn.play(script);

// The program's own settings folders, which play your own: a stand-in provider, and rules that allow everything.
const allowAll = { "*": "allow", bash: "allow", read: "allow", glob: "allow", edit: "allow", "yours_*": "allow", external_directory: "allow" };
await yourSettings(
  kind,
  path.join(root, "home"),
  standIn.url,
  kind === "opencode"
    ? { permission: allowAll, agent: { build: { permission: allowAll } }, mcp: { yours: { type: "local", command: [yours.command, ...yours.args] } } }
    : { tools: { allowed: ["read_file", "glob", "run_shell_command", "replace", "mcp_yours_overview"] }, mcpServers: { yours: { command: yours.command, args: yours.args, trust: true } } },
);

const events: RunEvent[] = [];
let run: Run | undefined;
const folder = await writeRunFolder(await mkdtemp(path.join(root, "run-")));
run = await startAcpRun(
  {
    python: PYTHON,
    folder,
    work: chat,
    message: "What moves here?",
    model: kind === "opencode" ? OPENCODE_STAND_IN : "gemini-2.5-flash",
    ask: values.ask ?? false,
    quietLimitMs: 120_000,
    onEvent(event) {
      events.push(event);
      // With Ask first, the engineer allows every tool they are asked about.
      if (event.type === "permission") run?.permit(event.id, true);
    },
  },
  { kind, program },
);
const end = await run.ended;
await standIn.close();

const tooled = seen.filter((request) => Array.isArray(request.body.tools) && request.body.tools.length > 0);
const offered = (request: StandInRequest) =>
  ((request.body.tools ?? []) as Record<string, unknown>[]).flatMap((tool) => {
    const fn = tool.function as { name?: string } | undefined;
    const declarations = tool.functionDeclarations as { name?: string }[] | undefined;
    return fn?.name ? [fn.name] : (declarations ?? []).map((item) => String(item.name));
  });
console.log(`${kind}: the run ended "${end.end}"${end.message ? ` (${end.message})` : ""}.`);
console.log(`Tools offered to the model: ${tooled[0] ? offered(tooled[0]).join(", ") || "none" : "no request with tools"}`);
const answers = tooled[1]?.body;
const results =
  api === "chat"
    ? ((answers?.messages ?? []) as { role?: string; tool_call_id?: string; content?: unknown }[]).filter((item) => item.role === "tool").map((item) => `${item.tool_call_id}: ${JSON.stringify(item.content).slice(0, 200)}`)
    : ((answers?.contents ?? []) as { parts?: { functionResponse?: { name?: string; response?: unknown } }[] }[]).flatMap((item) => item.parts ?? []).flatMap((part) => (part.functionResponse ? [`${part.functionResponse.name}: ${JSON.stringify(part.functionResponse.response).slice(0, 200)}`] : []));
console.log(`What each call gave back:\n  ${results.join("\n  ") || "nothing"}`);
console.log(`Kinemate's events: ${events.map((event) => event.type + ("name" in event ? ` ${String(event.name)}` : "") + (event.type === "tool-end" ? ` failed=${event.failed}` : "")).join(", ")}`);
await rm(ROOT, { recursive: true, force: true });
