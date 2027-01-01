// The stand-in Claude Code's run mode, for tests: it plays a script against the real Python tool
// box, which it starts from the MCP server the Agent SDK sent in `initialize`, as Claude Code does.
// It answers in the message shapes of Claude Code 2.1.337. Set by the test:
//   FAKE_CLAUDE_SCRIPT      a JSON file: { steps, end, usage }. Each step is one of
//                           { say: text }, { call: tool, args }, { web: tool, args, fails? }, { permission: tool, input? }, { limit: info },
//                           { hang: true }, { crash: words }, { writes: tool, pieces, every, empty? }, or
//                           { together: [steps] }, played at the same time.
//                           `writes` sends a tool's input in `pieces` pieces, one `every` ms, as Claude Code does while
//                           it writes one, and only when it was asked for them. With `empty`, nothing is in them.
//                           `end` is "success" (the default), "budget", "error" (the turn failed, with the words
//                           `error`) or "limit" (the plan's limit stopped it).
//                           `usage` is what each turn costs in tokens. `web` uses one of Claude Code's own web
//                           tools, such as WebSearch, and answers it with made-up results, or the error `fails`.
//                           `crash` prints its words as an error and exits with code 3 at once, as a crash does.
//                           With `noToolbox`, it says the tool box didn't start, and never starts it.
//                           With `hangAtStart`, the stand-in never answers anything (fake-claude.mjs).
//   FAKE_CLAUDE_RUN_RECORD  a file. It gets a line with the MCP servers sent, the tool box's process
//                           number, the system prompt, the first message, the session it resumed and the
//                           folder it ran in, then a line with the answer to each permission and with each
//                           call of the tool box (`tool`, `args`, and `failed` when the tool box refused it)
//                           followed by one with its answer, each text by itself (`answered`).
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// The model it was started on by its full id, as Claude Code answers on the model chosen, else Kinemate's usual one.
const MODEL = process.argv.find((arg) => arg.startsWith("--model=claude-"))?.slice("--model=".length) ?? "claude-opus-5-5";
const TURN = { input_tokens: 10, output_tokens: 200, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 };

/**
 * Plays the script. `send` writes one message, `ask` sends a control request and waits for its
 * answer. `session` is the run's session: its id, the one it resumed, and where to keep it.
 */
export async function playRun({ send, ask, servers, system, prompt, session }) {
  const script = JSON.parse(readFileSync(process.env.FAKE_CLAUDE_SCRIPT, "utf8"));
  const usage = script.usage ?? TURN;
  const toolbox = script.noToolbox ? { tools: [] } : await startToolbox(servers?.kinemate);
  note({ mcpServers: servers, toolbox: toolbox.pid, system, prompt, resume: session?.resumed ?? null, cwd: process.cwd() });
  send({
    type: "system",
    subtype: "init",
    cwd: process.cwd(),
    tools: toolbox.tools,
    mcp_servers: [{ name: "kinemate", status: toolbox.client ? "connected" : "failed" }],
    model: MODEL,
    permissionMode: "default",
    apiKeySource: process.env.ANTHROPIC_API_KEY ? "ANTHROPIC_API_KEY" : "none",
    claude_code_version: "2.1.337",
  });
  let turns = 0;
  const turn = (content) => {
    turns += 1;
    send({ type: "assistant", message: { id: `msg_${turns}`, type: "message", role: "assistant", model: MODEL, content, usage }, parent_tool_use_id: null });
  };
  const play = async (step) => {
    if (step.together) await Promise.all(step.together.map(play));
    if (step.say) turn([{ type: "text", text: step.say }]);
    if (step.limit) send({ type: "rate_limit_event", rate_limit_info: step.limit });
    if (step.hang) await new Promise(() => {});
    if (step.crash) {
      process.stderr.write(`${step.crash}\n`);
      process.exit(3);
    }
    if (step.writes && process.argv.includes("--include-partial-messages")) {
      const piece = (event) => send({ type: "stream_event", event: { index: 1, ...event }, parent_tool_use_id: null });
      piece({ type: "content_block_start", content_block: { type: "tool_use", id: "toolu_pieces", name: `mcp__kinemate__${step.writes}`, input: {} } });
      for (let sent = 0; sent < step.pieces; sent += 1) {
        await sleep(step.every);
        piece({ type: "content_block_delta", delta: { type: "input_json_delta", partial_json: step.empty ? "" : '{"step": ' } });
      }
      piece({ type: "content_block_stop" });
    } else if (step.writes) await sleep(step.pieces * step.every);
    if (step.permission) {
      const response = await ask({ subtype: "can_use_tool", tool_name: step.permission, input: step.input ?? {}, tool_use_id: randomUUID() });
      note({ permission: response.behavior });
    }
    if (step.web) {
      const id = `toolu_${turns + 1}`;
      turn([{ type: "tool_use", id, name: step.web, input: step.args ?? {} }]);
      const content = step.fails ? `<tool_use_error>${step.fails}</tool_use_error>` : "Made-up results from the web.";
      send({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, is_error: !!step.fails }] }, parent_tool_use_id: null });
    }
    if (step.call) {
      const id = `toolu_${turns + 1}`;
      turn([{ type: "tool_use", id, name: `mcp__kinemate__${step.call}`, input: step.args ?? {} }]);
      const result = await toolbox.client.callTool({ name: step.call, arguments: step.args ?? {} }, undefined, { timeout: 3_600_000 });
      note({ tool: step.call, args: step.args ?? {}, failed: result.isError === true });
      note({ answered: result.content.flatMap((part) => (part.type === "text" ? [part.text] : [])) });
      const content = [{ type: "tool_result", tool_use_id: id, content: result.content, is_error: result.isError === true }];
      send({ type: "user", message: { role: "user", content }, parent_tool_use_id: null });
    }
  };
  for (const step of script.steps) await play(step);
  send(result(script.end ?? "success", usage, turns, session?.keep, script.error));
  await toolbox.client?.close();
}

function note(line) {
  if (process.env.FAKE_CLAUDE_RUN_RECORD) appendFileSync(process.env.FAKE_CLAUDE_RUN_RECORD, `${JSON.stringify(line)}\n`);
}

async function startToolbox(server) {
  if (!server) return { tools: [] };
  const transport = new StdioClientTransport({ command: server.command, args: server.args, env: { ...process.env, ...server.env }, stderr: "inherit" });
  const client = new Client({ name: "fake-claude", version: "2.1.337" });
  try {
    await client.connect(transport);
  } catch {
    return { tools: [] };
  }
  const { tools } = await client.listTools();
  return { client, pid: transport.pid, tools: tools.map((tool) => `mcp__kinemate__${tool.name}`) };
}

/**
 * The last message. Like Claude Code, a resumed session's totals go on from the ones it kept, so
 * they count its earlier turns too; then the session keeps the new totals.
 */
function result(end, usage, turns, keep, error = "Claude Code stopped with an error.") {
  const was = keep?.before?.tokens ?? { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 };
  const tokens = {
    inputTokens: was.inputTokens + usage.input_tokens * turns,
    outputTokens: was.outputTokens + usage.output_tokens * turns,
    cacheReadInputTokens: was.cacheReadInputTokens + usage.cache_read_input_tokens * turns,
    cacheCreationInputTokens: was.cacheCreationInputTokens + usage.cache_creation_input_tokens * turns,
  };
  const usd = (tokens.inputTokens * 4 + tokens.outputTokens * 20 + tokens.cacheReadInputTokens * 0.2 + tokens.cacheCreationInputTokens * 8) / 1e6;
  if (keep) {
    mkdirSync(path.dirname(keep.file), { recursive: true });
    writeFileSync(keep.file, JSON.stringify({ cwd: keep.cwd, tokens }));
  }
  const common = { type: "result", duration_ms: 900, duration_api_ms: 600, num_turns: turns, usage: {}, total_cost_usd: usd, modelUsage: { [MODEL]: { ...tokens, costUSD: usd } }, permission_denials: [] };
  if (end === "budget") return { ...common, subtype: "error_max_budget_usd", is_error: true, stop_reason: null, errors: ["Reached maximum budget"] };
  if (end === "error") return { ...common, subtype: "error_during_execution", is_error: true, stop_reason: null, errors: [error] };
  // At the plan's limit Claude Code ends with a "success" that is an error, in its own words.
  if (end === "limit") return { ...common, subtype: "success", is_error: true, stop_reason: null, result: "You've hit your limit" };
  return { ...common, subtype: "success", is_error: false, stop_reason: "end_turn", result: "Handed in." };
}
