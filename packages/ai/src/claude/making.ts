import { mkdir } from "node:fs/promises";
import { createSdkMcpServer, type Options, query, type SDKUserMessage, tool } from "@anthropic-ai/claude-agent-sdk";
import { stopProgram } from "@kinemate/programs";
import type { RunCost, RunEffort, RunEvent, SessionTotal } from "@kinemate/schema";
import { z, type ZodRawShape, type ZodType } from "zod";
import { errorText } from "../problems.ts";
import { TOOLBOX } from "../tools.ts";
import { cleanEnvironment } from "./environment.ts";
import { Pages, type Searched, type Source } from "./pages.ts";
import { claudeProcess } from "./process.ts";
import { CLAUDE_WEB_TOOLS, PREFIX, RunReader } from "./reader.ts";
import type { ClaudeConnection } from "./run.ts";

/** A tool that runs in this program, for Make. The AI sees `shape`, but `run` gets the input as it was sent, unchecked: so one wrong letter in a long plan costs a short answer, not the whole plan again. */
export type MakingTool = { name: string; about: string; shape: ZodRawShape; run: (input: Record<string, unknown>) => Promise<{ text: string; failed?: boolean; pictures?: Picture[] }> };
export type { Searched, Source };
export type Picture = { type: "image/png" | "image/jpeg" | "image/webp"; data: string };
export type MakingEvent =
  | { type: "text"; text: string }
  /** She thinks. `said` is the short summary her program gives of it, so far, and null once she is done. */
  | { type: "thinking"; said: string | null }
  /** The AI writes the input of a tool, as JSON, `sent` so far: a long plan takes a minute or two. */
  | { type: "writing"; tool: string; sent: string }
  /** A search or a page she reads, as a row of the chat: begun, then ended. */
  | { type: "web"; row: Extract<RunEvent, { type: "tool" | "tool-end" }> }
  | { type: "sources"; sources: Source[] };
export type MakingSettings = {
  instructions: string;
  message: string;
  pictures?: Picture[];
  tools: MakingTool[];
  /** She may search the web, and open what a search gave back. Off, the run has no web tool at all. */
  web: boolean;
  model?: string;
  effort: RunEffort;
  /** An empty folder Claude Code works in, the same for every turn of a session. It is made when it isn't there. */
  folder: string;
  resume?: string;
  /** What the session it goes on from took so far. */
  before?: SessionTotal;
  signal: AbortSignal;
  onEvent: (event: MakingEvent) => void;
};
export type Making = { end: "done" | "failed" | "stopped"; message?: string; session?: string; /** What the whole session took, for the next run's `before`. */ total?: SessionTotal; cost: RunCost; seconds: number; searched?: Searched };

const INPUT_WAITS_MS = 2 * 60 * 60_000;

/** One run for Make: your own Claude Code, sealed, with only the tools given and the web. */
export async function runMaking(settings: MakingSettings, connection: ClaudeConnection): Promise<Making> {
  const started = performance.now();
  await mkdir(settings.folder, { recursive: true });
  const reader = new RunReader({ resumed: settings.resume, before: settings.before });
  let stderr = "";
  const claude = claudeProcess((text) => (stderr += text));
  const abort = new AbortController();
  const stop = () => {
    abort.abort();
    void stopProgram(claude.child());
  };
  if (settings.signal.aborted) abort.abort();
  settings.signal.addEventListener("abort", stop, { once: true });
  let finish = () => {};
  const finished = new Promise<void>((resolve) => (finish = resolve));
  const pages = new Pages();
  const web = settings.web ? [...CLAUDE_WEB_TOOLS.keys()] : [];
  const server = createSdkMcpServer({
    name: TOOLBOX,
    alwaysLoad: true,
    timeout: INPUT_WAITS_MS,
    tools: settings.tools.map(({ name, about, shape, run }) =>
      tool(name, about, described(shape), async (input) => {
        const { text, failed, pictures = [] } = await run(input as Record<string, unknown>).catch((error: unknown) => ({ text: errorText(error), failed: true, pictures: [] }));
        return { content: [{ type: "text", text }, ...pictures.map(({ type, data }) => ({ type: "image" as const, data, mimeType: type }))], isError: failed };
      }),
    ),
  });
  const options: Options = {
    pathToClaudeCodeExecutable: connection.program,
    settingSources: [],
    tools: web,
    skills: [],
    mcpServers: { [TOOLBOX]: server },
    strictMcpConfig: true,
    // A tool listed here runs without `canUseTool`, which counts the searches.
    allowedTools: settings.tools.map(({ name }) => PREFIX + name),
    canUseTool: async (name, input) => {
      const no = web.includes(name) ? pages.refuse(name, input) : "There is no such tool here.";
      return no ? { behavior: "deny", message: no } : { behavior: "allow", updatedInput: input };
    },
    persistSession: true,
    includePartialMessages: true,
    systemPrompt: settings.instructions,
    model: settings.model,
    thinking: { type: "adaptive", display: "summarized" },
    effort: settings.effort,
    cwd: settings.folder,
    // A question to the engineer may wait for hours, and the way to our tools must stay open so long.
    env: { ...cleanEnvironment(connection.kind, connection.apiKey, process.env, process.platform, connection.provider), CLAUDE_CODE_STREAM_CLOSE_TIMEOUT: String(INPUT_WAITS_MS) },
    abortController: abort,
    spawnClaudeCodeProcess: claude.spawn,
    ...(settings.resume && { resume: settings.resume }),
  };
  /** The one message, and then the line is kept open until the run ends: our tools answer over it. */
  async function* messages(): AsyncGenerator<SDKUserMessage> {
    const pictures = (settings.pictures ?? []).map(({ type, data }) => ({ type: "image" as const, source: { type: "base64" as const, media_type: type, data } }));
    yield { type: "user", parent_tool_use_id: null, message: { role: "user", content: [...pictures, { type: "text", text: settings.message }] } };
    await finished;
  }
  let end: Making["end"] = "failed";
  let message: string | undefined;
  let writing: { tool: string; sent: string } | null = null;
  let thought: string | null = null;
  try {
    for await (const sent of query({ prompt: messages(), options })) {
      if (sent.type === "stream_event") {
        const { event } = sent;
        if (event.type === "content_block_start" && event.content_block.type === "tool_use") writing = { tool: event.content_block.name.replace(PREFIX, ""), sent: "" };
        else if (event.type === "content_block_start" && event.content_block.type === "thinking") settings.onEvent({ type: "thinking", said: (thought = "") });
        else if (event.type === "content_block_delta" && event.delta.type === "thinking_delta" && thought !== null) settings.onEvent({ type: "thinking", said: (thought += event.delta.thinking) });
        else if (event.type === "content_block_stop") {
          writing = null;
          if (thought !== null) settings.onEvent({ type: "thinking", said: (thought = null) });
        }
        else if (writing && event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
          writing.sent += event.delta.partial_json;
          settings.onEvent({ type: "writing", ...writing });
        }
        continue;
      }
      for (const row of reader.read(sent)) {
        if (row.type === "tool" && /^web_/.test(row.tool ?? "")) pages.began(row.id, row.tool === "web_search");
        else if (row.type !== "tool-end" || !pages.ended(row.id)) continue;
        settings.onEvent({ type: "web", row });
      }
      if (sent.type === "assistant") {
        for (const block of sent.message.content) {
          if (block.type === "text" && block.text.trim()) settings.onEvent({ type: "text", text: block.text.trim() });
        }
      } else if (sent.type === "user" && Array.isArray(sent.message.content)) {
        const sources = sent.message.content.flatMap((block) => (block.type === "tool_result" ? pages.read(block.tool_use_id ?? "", block.content) : []));
        if (sources.length > 0) settings.onEvent({ type: "sources", sources });
      }
      if (reader.ending) {
        end = reader.ending.end === "done" ? "done" : "failed";
        message = reader.ending.message;
        break;
      }
    }
  } catch (error) {
    message = stderr.trim().split("\n").at(-1) || errorText(error);
  } finally {
    finish();
    settings.signal.removeEventListener("abort", stop);
    await stopProgram(claude.child());
  }
  if (settings.signal.aborted) end = "stopped";
  return { end, message, session: reader.counted?.id ?? settings.resume, total: reader.counted?.total, cost: reader.cost(), seconds: (performance.now() - started) / 1000, searched: pages.searched };
}

/** `shape` as the AI reads it, letting everything through. */
const described = (shape: ZodRawShape): ZodRawShape =>
  Object.fromEntries(
    Object.entries(shape).map(([key, one]) => {
      const { $schema: _, ...asJson } = z.toJSONSchema(one as ZodType, { io: "input" });
      const open = z.any().meta(asJson);
      return [key, (one as ZodType).safeParse(undefined).success ? open.optional() : open];
    }),
  );
