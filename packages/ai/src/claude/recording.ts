import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

type Fields = Record<string, unknown>;

const TOKENS = ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"];
const MODEL_TOKENS = ["inputTokens", "outputTokens", "cacheReadInputTokens", "cacheCreationInputTokens"];

/**
 * Keeps only the fields of each message that Kinemate reads, so paths, account details, skill names,
 * the plan's usage share and the words of tool answers never reach the repository. Anything new
 * that Claude Code adds later is left out too, until Kinemate needs it and it is added here. Message
 * and tool use ids become short names ("m1", "t1"), which still pair a tool's answer with its use.
 */
export function recorder(): (message: SDKMessage) => Fields {
  const names = new Map<string, string>();
  const rename = (kind: string, id: unknown) => {
    if (typeof id !== "string") return id;
    if (!names.has(id)) names.set(id, `${kind}${names.size + 1}`);
    return names.get(id);
  };
  const block = (b: Fields): Fields[] => {
    if (b.type === "text") return [pick(b, ["type", "text"])];
    if (b.type === "tool_use") return [{ ...pick(b, ["type", "name", "input"]), id: rename("t", b.id) }];
    if (b.type === "tool_result") return [{ ...pick(b, ["type", "is_error"]), tool_use_id: rename("t", b.tool_use_id) }];
    return [];
  };
  const blocks = (content: unknown) => (Array.isArray(content) ? (content as Fields[]).flatMap(block) : []);

  const kept: Record<string, (m: Fields) => Fields> = {
    system: (m) =>
      m.subtype === "init"
        ? {
            ...pick(m, ["type", "subtype", "model", "claude_code_version", "apiKeySource", "permissionMode", "tools"]),
            ...(Array.isArray(m.mcp_servers) && { mcp_servers: (m.mcp_servers as Fields[]).map((server) => pick(server, ["name", "status"])) }),
          }
        : pick(m, ["type", "subtype"]),
    assistant: (m) => {
      const message = m.message as Fields;
      return {
        ...pick(m, ["type", "error"]),
        message: {
          ...(message.id !== undefined && { id: rename("m", message.id) }),
          ...pick(message, ["model"]),
          ...(message.usage !== undefined && { usage: pick(message.usage as Fields, TOKENS) }),
          content: blocks(message.content),
        },
      };
    },
    user: (m) => ({ type: m.type, message: { content: blocks((m.message as Fields).content) } }),
    rate_limit_event: (m) => ({ type: m.type, rate_limit_info: pick(m.rate_limit_info as Fields, ["status", "resetsAt", "rateLimitType"]) }),
    result: (m) => ({
      ...pick(m, ["type", "subtype", "is_error", "result", "errors", "total_cost_usd", "duration_ms", "num_turns"]),
      ...(m.modelUsage !== undefined && {
        modelUsage: Object.fromEntries(Object.entries(m.modelUsage as Record<string, Fields>).map(([model, used]) => [model, pick(used, MODEL_TOKENS)])),
      }),
    }),
  };
  return (message) => {
    const fields = message as unknown as Fields;
    return (kept[message.type] ?? ((m: Fields) => pick(m, ["type", "subtype"])))(fields);
  };
}

function pick(from: Fields, names: readonly string[]): Fields {
  return Object.fromEntries(names.filter((name) => from[name] !== undefined).map((name) => [name, from[name]]));
}

/** Reads a recording: one SDK message per line. */
export async function readRecording(file: string): Promise<SDKMessage[]> {
  const text = await readFile(file, "utf8");
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as SDKMessage);
}

/** Saves messages as a recording, with only the fields Kinemate reads. */
export function recordingText(messages: SDKMessage[]): string {
  const keep = recorder();
  return `${messages.map((message) => JSON.stringify(keep(message))).join("\n")}\n`;
}

const recordings = (name: string) => fileURLToPath(new URL(`../../test/recordings/${name}`, import.meta.url));
/** Your Claude Code answering the test question. */
export const RECORDING = recordings("test-question-ok.jsonl");
/** Your Claude Code finding what moves in the test conveyor. */
export const RUN_RECORDING = recordings("run-test-conveyor.jsonl");
