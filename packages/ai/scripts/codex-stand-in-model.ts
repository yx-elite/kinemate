// A stand-in model service for Codex, for scripts/codex-contract-transcripts.ts: a small server on
// this computer that answers Codex's model requests (the Responses API, streamed) from a script, so a
// real Codex runs a whole turn without asking any AI. It costs nothing and needs no sign-in.
import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * One answer of the stand-in: the stream's events, or an error with an HTTP status. `hang` stops the
 * stream after that many events and keeps it open, as a model that is still thinking.
 */
export type StandInStep = { events: Record<string, unknown>[]; hang?: number } | { status: number; body: unknown };

/** The answer to each model request, by how many tool results the request holds since the engineer's last message. */
export type StandInScript = StandInStep[];

const USAGE = { input_tokens: 1200, input_tokens_details: { cached_tokens: 800 }, output_tokens: 90, output_tokens_details: { reasoning_tokens: 30 }, total_tokens: 1290 };

/** A whole message from the model, sent in two pieces. */
export function message(id: string, words: string): Record<string, unknown>[] {
  const half = Math.ceil(words.length / 2);
  return [
    { type: "response.output_item.added", output_index: 0, item: { type: "message", role: "assistant", id, content: [] } },
    { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: words.slice(0, half) },
    { type: "response.output_text.delta", item_id: id, output_index: 0, content_index: 0, delta: words.slice(half) },
    { type: "response.output_item.done", output_index: 0, item: { type: "message", role: "assistant", id, content: [{ type: "output_text", text: words }] } },
  ];
}

/** The model calls one of the tool box's tools, through Codex's script tool, as the newest Codex models do. */
export function toolboxCall(id: string, tool: string, args: Record<string, unknown>): Record<string, unknown>[] {
  const input = `const answer = await tools.mcp__kinemate__${tool}(${JSON.stringify(args)});\ntext(answer);`;
  return [{ type: "response.output_item.done", output_index: 0, item: { type: "custom_tool_call", id, call_id: `call_${id}`, name: "exec", input } }];
}

/** Starts the stand-in on a free port of this computer. `script` may be changed between turns. */
export async function startStandIn(first: StandInScript): Promise<{ url: string; play(script: StandInScript): void; close(): Promise<void> }> {
  let script = first;
  let responses = 0;
  const open = new Set<http.ServerResponse>();
  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      if (!request.url?.endsWith("/responses")) return void response.writeHead(404).end();
      const input = ((JSON.parse(body || "{}") as { input?: { role?: string; type?: string }[] }).input ?? []);
      const lastAsked = input.findLastIndex((item) => item.role === "user");
      const results = input.slice(lastAsked + 1).filter((item) => String(item.type).endsWith("_output")).length;
      const step = script[Math.min(results, script.length - 1)];
      if (!step) return void response.writeHead(500).end();
      if ("status" in step) return void response.writeHead(step.status, { "content-type": "application/json" }).end(JSON.stringify(step.body));
      const id = `resp_${++responses}`;
      const events = [{ type: "response.created", response: { id } }, ...step.events, { type: "response.completed", response: { id, usage: USAGE } }];
      response.writeHead(200, { "content-type": "text/event-stream" });
      open.add(response);
      response.on("close", () => open.delete(response));
      const last = step.hang ?? events.length;
      const send = (at: number) => {
        if (at >= last) return void (step.hang === undefined && response.end());
        const event = events[at];
        response.write(`event: ${String(event?.type)}\ndata: ${JSON.stringify(event)}\n\n`);
        setTimeout(() => send(at + 1), 10);
      };
      send(0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    play: (next) => void (script = next),
    async close() {
      for (const response of open) response.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
