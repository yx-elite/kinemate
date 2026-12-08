import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

type Fields = Record<string, unknown>;

/**
 * The fields of each message that Kinemate reads, and nothing else. A recording keeps only these,
 * so ids, paths, account details, skill names and usage numbers never reach the repository. Anything new that
 * Claude Code adds later is left out too, until Kinemate needs it and it is added here.
 */
const KEPT: Record<string, (message: Fields) => Fields> = {
  system: (m) =>
    m.subtype === "init"
      ? pick(m, ["type", "subtype", "model", "claude_code_version", "apiKeySource", "permissionMode", "tools", "mcp_servers"])
      : pick(m, ["type", "subtype"]),
  assistant: (m) => ({
    ...pick(m, ["type", "error"]),
    message: { content: textBlocks((m.message as Fields).content) },
  }),
  rate_limit_event: (m) => ({ type: m.type, rate_limit_info: pick(m.rate_limit_info as Fields, ["status", "resetsAt", "rateLimitType"]) }),
  result: (m) => pick(m, ["type", "subtype", "is_error", "result", "errors", "total_cost_usd", "duration_ms", "num_turns"]),
};

/** One message as it goes into a recording: only the fields in `KEPT`. */
export function keepWhatKinemateReads(message: SDKMessage): Fields {
  const fields = message as unknown as Fields;
  return (KEPT[message.type] ?? ((m: Fields) => pick(m, ["type", "subtype"])))(fields);
}

function pick(from: Fields, names: readonly string[]): Fields {
  return Object.fromEntries(names.filter((name) => from[name] !== undefined).map((name) => [name, from[name]]));
}

function textBlocks(content: unknown): Fields[] {
  if (!Array.isArray(content)) return [];
  return content.filter((block: Fields) => block.type === "text").map((block: Fields) => pick(block, ["type", "text"]));
}

/** Reads a recording: one SDK message per line. */
export async function readRecording(file: string): Promise<SDKMessage[]> {
  const text = await readFile(file, "utf8");
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as SDKMessage);
}

export const RECORDING = fileURLToPath(new URL("../test/recordings/test-question-ok.jsonl", import.meta.url));
