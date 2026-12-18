// A stand-in model service for the contract recorders (scripts/*-contract-transcripts.ts): a small
// server on this computer that answers a program's model requests from a script, so a real program
// runs a whole turn without asking any AI. It costs nothing and needs no sign-in. It speaks three
// model services, streamed: OpenAI's Responses API (Codex), OpenAI's chat completions (OpenCode, and
// most other services) and Gemini's API (Gemini CLI).
import { mkdir, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

/**
 * One answer of the stand-in: the stream's events, or an error with an HTTP status. `hang` stops the
 * stream after that many events and keeps it open, as a model that is still thinking.
 */
export type StandInStep = { events: Record<string, unknown>[]; hang?: number } | { status: number; body: unknown };

/** The answer to each model request, by how many tool results the request holds since the engineer's last message. */
export type StandInScript = StandInStep[];

/** The model service the stand-in speaks. */
export type StandInApi = "responses" | "chat" | "gemini";

/** A model request the stand-in got: which service, and its body, for a probe to look at. */
export type StandInRequest = { url: string; body: Record<string, unknown> };

const USAGE = { input_tokens: 1200, input_tokens_details: { cached_tokens: 800 }, output_tokens: 90, output_tokens_details: { reasoning_tokens: 30 }, total_tokens: 1290 };
const CHAT_USAGE = { prompt_tokens: 1200, completion_tokens: 90, total_tokens: 1290, prompt_tokens_details: { cached_tokens: 800 } };
const GEMINI_USAGE = { promptTokenCount: 1200, candidatesTokenCount: 60, thoughtsTokenCount: 30, cachedContentTokenCount: 800, totalTokenCount: 1290 };

/** A whole message from the model, sent in two pieces (Responses API). */
export function message(id: string, words: string): Record<string, unknown>[] {
  const half = Math.ceil(words.length / 2);
  return [
    { type: "response.output_item.added", output_index: 0, item: { type: "message", role: "assistant", id, content: [] } },
    { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: words.slice(0, half) },
    { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: words.slice(half) },
    { type: "response.output_item.done", output_index: 0, item: { type: "message", role: "assistant", id, content: [{ type: "output_text", text: words }] } },
  ];
}

/** The model calls one of the tool box's tools, through Codex's script tool, as the newest Codex models do (Responses API). */
export function toolboxCall(id: string, tool: string, args: Record<string, unknown>): Record<string, unknown>[] {
  const input = `const answer = await tools.mcp__kinemate__${tool}(${JSON.stringify(args)});\ntext(answer);`;
  return [{ type: "response.output_item.done", output_index: 0, item: { type: "custom_tool_call", id, call_id: `call_${id}`, name: "exec", input } }];
}

/** A whole message from the model, sent in two pieces (chat completions). */
export function chatMessage(words: string): Record<string, unknown>[] {
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half), words.slice(half)].map((content) => ({ choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] }));
}

/** The model calls tools, by the program's own names, all in one answer (chat completions). */
export function chatToolCalls(calls: { id: string; name: string; args: Record<string, unknown> }[]): Record<string, unknown>[] {
  return calls.map(({ id, name, args }, index) => ({ choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null }] }));
}

/** A whole message from the model, sent in two pieces (Gemini). */
export function geminiMessage(words: string): Record<string, unknown>[] {
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half), words.slice(half)].map((text) => ({ candidates: [{ index: 0, content: { role: "model", parts: [{ text }] } }] }));
}

/** The model calls tools, by the program's own names, all in one answer (Gemini). */
export function geminiToolCalls(calls: { name: string; args: Record<string, unknown> }[]): Record<string, unknown>[] {
  return [{ candidates: [{ index: 0, content: { role: "model", parts: calls.map((call) => ({ functionCall: call })) } }] }];
}

/** The model OpenCode runs on the stand-in, as `provider/model`. */
export const OPENCODE_STAND_IN = "stand-in/model";

/**
 * Gives OpenCode or Gemini CLI settings folders of their own under `home`, which play yours: they point
 * it at the stand-in on `url`, with `more` settings on top. Your own settings are left alone. It sets
 * this process's environment, which the program starts with.
 */
export async function yourSettings(kind: "opencode" | "gemini-cli", home: string, url: string, more: Record<string, unknown> = {}): Promise<void> {
  if (kind === "opencode") {
    // A price and a context size, so OpenCode says what a turn cost.
    const model = { name: "Stand-in model", tool_call: true, cost: { input: 1, output: 4, cache_read: 0.1 }, limit: { context: 200_000, output: 32_000 } };
    const config = { provider: { "stand-in": { npm: "@ai-sdk/openai-compatible", name: "Stand-in", options: { baseURL: url, apiKey: "none" }, models: { model } } }, model: OPENCODE_STAND_IN, ...more };
    for (const name of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"]) process.env[name] = path.join(home, name.toLowerCase());
    await mkdir(path.join(home, "xdg_config_home", "opencode"), { recursive: true });
    await writeFile(path.join(home, "xdg_config_home", "opencode", "opencode.json"), JSON.stringify(config, null, 2));
    process.env.OPENCODE_DISABLE_MODELS_FETCH = "1";
    return;
  }
  process.env.GEMINI_CLI_HOME = home;
  await mkdir(path.join(home, ".gemini"), { recursive: true });
  await writeFile(path.join(home, ".gemini", "settings.json"), JSON.stringify({ security: { auth: { selectedType: "gemini-api-key" } }, ...more }, null, 2));
  process.env.GEMINI_API_KEY = "stand-in";
  process.env.GOOGLE_GEMINI_BASE_URL = url;
}

/** How each service is reached, counts the tool results of a request, and wraps a step's events into its stream. */
const APIS: Record<StandInApi, { path: RegExp; results(body: Record<string, unknown>): number; stream(id: string, events: Record<string, unknown>[]): string[] }> = {
  responses: {
    path: /\/responses$/,
    results(body) {
      const input = (body.input ?? []) as { role?: string; type?: string }[];
      return input.slice(input.findLastIndex((item) => item.role === "user") + 1).filter((item) => String(item.type).endsWith("_output")).length;
    },
    stream: (id, events) =>
      [{ type: "response.created", response: { id } }, ...events, { type: "response.completed", response: { id, usage: USAGE } }].map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`),
  },
  chat: {
    path: /\/chat\/completions$/,
    results(body) {
      const messages = (body.messages ?? []) as { role?: string }[];
      return messages.slice(messages.findLastIndex((item) => item.role === "user") + 1).filter((item) => item.role === "tool").length;
    },
    stream(id, events) {
      const calls = events.some((event) => JSON.stringify(event).includes('"tool_calls"'));
      const end = { choices: [{ index: 0, delta: {}, finish_reason: calls ? "tool_calls" : "stop" }], usage: CHAT_USAGE };
      return [...events, end].map((event) => `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created: 0, model: "stand-in", ...event })}\n\n`).concat("data: [DONE]\n\n");
    },
  },
  gemini: {
    path: /:streamGenerateContent/,
    results(body) {
      const contents = (body.contents ?? []) as { role?: string; parts?: Record<string, unknown>[] }[];
      const asked = contents.findLastIndex((item) => item.role === "user" && !(item.parts ?? []).some((part) => "functionResponse" in part));
      return contents.slice(asked + 1).flatMap((item) => item.parts ?? []).filter((part) => "functionResponse" in part).length;
    },
    stream(id, events) {
      const end = { candidates: [{ index: 0, content: { role: "model", parts: [{ text: "" }] }, finishReason: "STOP" }], usageMetadata: GEMINI_USAGE, responseId: id };
      return [...events, end].map((event) => `data: ${JSON.stringify(event)}\n\n`);
    },
  },
};

/**
 * Starts the stand-in on a free port of this computer, speaking `api`. `script` may be changed between
 * turns. A request with no tools, such as a program asking for a chat's title, gets a short answer of
 * its own. `seen` hears every model request, for a probe that checks which tools a program offered.
 */
export async function startStandIn(first: StandInScript, api: StandInApi = "responses", seen?: (request: StandInRequest) => void): Promise<{ url: string; play(script: StandInScript): void; close(): Promise<void> }> {
  const service = APIS[api];
  let script = first;
  let responses = 0;
  const open = new Set<http.ServerResponse>();
  const server = http.createServer((request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => (text += chunk.toString("utf8")));
    request.on("end", () => {
      const url = request.url?.split("?")[0] ?? "";
      if (!service.path.test(url)) return void response.writeHead(404).end();
      const body = JSON.parse(text || "{}") as Record<string, unknown>;
      seen?.({ url, body });
      const untooled = api !== "responses" && !(Array.isArray(body.tools) && body.tools.length > 0);
      const step: StandInStep | undefined = untooled ? { events: api === "chat" ? chatMessage("Stand-in") : geminiMessage("Stand-in") } : script[Math.min(service.results(body), script.length - 1)];
      if (!step) return void response.writeHead(500).end();
      if ("status" in step) return void response.writeHead(step.status, { "content-type": "application/json" }).end(JSON.stringify(step.body));
      const frames = service.stream(`resp_${++responses}`, step.events);
      response.writeHead(200, { "content-type": "text/event-stream" });
      open.add(response);
      response.on("close", () => open.delete(response));
      const last = step.hang ?? frames.length;
      const send = (at: number) => {
        if (at >= last) return void (step.hang === undefined && response.end());
        response.write(frames[at]);
        setTimeout(() => send(at + 1), 10);
      };
      send(0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${api === "gemini" ? "" : "/v1"}`,
    play: (next) => void (script = next),
    async close() {
      for (const response of open) response.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
