import os from "node:os";
import path from "node:path";
import { isObject } from "../program-lines.ts";
import type { TranscriptEntry, TranscriptHeader } from "../testing/transcript.ts";
import type { AcpProgram } from "./programs.ts";
import { inputOf, toolOfCall } from "./reader.ts";

/** One frame of a real run, as the recorder saw it: which way, when (ms since the start), and the frame. */
export type RecordedFrame = { direction: "send" | "receive"; at: number; frame: unknown };

/** The longest wait a transcript keeps between two frames, so a played back run takes seconds, not minutes. */
const MAX_WAIT_MS = 20;

/** The longest text a transcript keeps, such as a tool's answer: the tests read none in full. */
const MAX_TEXT = 400;

/** The most items a transcript keeps of a list inside a tool's input or answer, such as a proposal's steps. */
const MAX_ITEMS = 3;

/** Where a frame holds a tool's input or answer. */
const TOOL_DATA = new Set(["rawInput", "rawOutput", "args"]);

/** The rules the recorder cleans a run by, written into the transcript's note. */
export const CLEANING =
  "Cleaned by the recorder: the run's folder is <workspace>; your home folder is ~; session and tool call ids are numbered; Kinora's instructions, the first message, Python's path and Kinemate's version are <any>; the program's list of commands and skills is left out, because it names your own, and so is your plan's name (tier); texts are cut to 400 characters, and lists inside a tool's input or answer to 3 items; waits are cut to 20 ms.";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Turns the frames of a real run into a transcript a fake program can play: Kinemate's frames to
 * `send`, the program's to `receive`, cleaned (`CLEANING`), so no path, id or account detail of this
 * computer reaches the repository, and labelled by method. `root` is the folder the run worked in.
 * `folder` is the run folder inside it: the transcript always calls it `run`, as the tests lay it out,
 * so a resumed turn recorded in another folder plays back the same.
 */
export function transcriptOf(frames: readonly RecordedFrame[], root: string, header: Omit<TranscriptHeader, "type" | "protocol">, folder = path.join(root, "run"), how: TranscriptHow = {}): string {
  const ids = how.ids ?? new Map<string, string>();
  const number = (kind: string, id: string) => {
    if (!ids.has(id)) ids.set(id, `${kind}-${[...ids.values()].filter((made) => made.startsWith(`${kind}-`)).length + 1}`);
    return ids.get(id) as string;
  };
  const home = os.homedir();
  const host = os.hostname();
  // Only what the program says can name this computer: what Kinemate sends never does, and keeps
  // its own words, such as its name in `initialize`, on a computer called "kinemate".
  const clean = (value: unknown, key?: string, tool = false, said = true): unknown => {
    if (typeof value === "string") {
      if (key === "sessionId") return number("session", value);
      if (key === "toolCallId") return number("call", value);
      const short = value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
      const plain = short.split(folder).join(path.join(root, "run")).split(root).join("<workspace>").split(home).join("~");
      return (said ? plain.split(host).join("<host>") : plain).replace(UUID, (id) => number("id", id));
    }
    if (Array.isArray(value)) return (tool ? value.slice(0, MAX_ITEMS) : value).map((item) => clean(item, undefined, tool, said));
    if (isObject(value)) {
      // agy's `tier` names the account's plan.
      const kept = Object.entries(value).filter(([inner, item]) => !(inner === "tier" && isObject(item)));
      return Object.fromEntries(kept.map(([inner, item]) => [inner, clean(item, inner, tool || TOOL_DATA.has(inner), said)]));
    }
    return value;
  };

  /** Methods of the requests each side sent, by id, to label the answers. */
  const asked = { send: new Map<unknown, string>(), receive: new Map<unknown, string>() };
  const entries: TranscriptEntry[] = [];
  let last = 0;
  for (const { direction, at, frame } of frames) {
    if (!isObject(frame)) continue;
    const update = isObject(frame.params) && isObject(frame.params.update) ? frame.params.update : undefined;
    // The program's commands and skills name the person's own: never kept.
    if (update?.sessionUpdate === "available_commands_update" || how.skip?.(frame)) continue;
    const tool = direction === "receive" ? how.toolCall?.(frame) : undefined;
    if (tool) entries.push({ type: "tool", label: `tool ${tool.name}`, name: tool.name, args: clean(tool.args, undefined, true) as Record<string, unknown> });
    const method = typeof frame.method === "string" ? frame.method : undefined;
    if (method && "id" in frame) asked[direction].set(frame.id, method);
    const answers = !method && "id" in frame ? asked[direction === "send" ? "receive" : "send"].get(frame.id) : undefined;
    const item = isObject(frame.params) && isObject(frame.params.item) ? frame.params.item : undefined;
    const detail = update ? String(update.sessionUpdate) : item ? String(item.type) : undefined;
    const label = method ? (detail ? `${method} ${detail}` : method) : `${answers ?? "?"} ${"error" in frame ? "error" : "result"}`;
    const cleaned = direction === "send" ? (how.hide ?? hideOwn)(clean(frame, undefined, false, false) as Record<string, unknown>) : clean(frame);
    if (direction === "send") entries.push({ type: "send", label, frame: cleaned });
    else entries.push({ type: "receive", label, frame: cleaned, afterMs: Math.min(MAX_WAIT_MS, Math.max(0, Math.round(at - last))) });
    last = at;
  }
  const head: TranscriptHeader = { type: "transcript", protocol: how.protocol ?? "acp", ...header };
  return [head, ...entries].map((line) => JSON.stringify(line)).join("\n") + "\n";
}

/**
 * How a transcript is made for a protocol other than ACP. `ids`: the numbers given to ids so far,
 * shared by the turns of one chat so a resumed turn names its session as the first did. `skip`:
 * frames left out. `toolCall`: the tool box's tool a received frame says was called, which the fake
 * program then calls itself, just before that frame. `hide`: Kinemate's own words in a frame it sends.
 */
export type TranscriptHow = {
  protocol?: string;
  ids?: Map<string, string>;
  skip?: (frame: Record<string, unknown>) => boolean;
  toolCall?: (frame: Record<string, unknown>) => { name: string; args: Record<string, unknown> } | undefined;
  hide?: (sent: Record<string, unknown>) => Record<string, unknown>;
};

/**
 * For `TranscriptHow.toolCall`: the tool box's tool a frame from an ACP program says ran, once the
 * program says the call completed, with the input it told of last. Each recording needs its own.
 */
export function acpToolCalls(spec: AcpProgram): (frame: Record<string, unknown>) => { name: string; args: Record<string, unknown> } | undefined {
  const calls = new Map<string, { name: string; args: Record<string, unknown> }>();
  return (frame) => {
    const update = frame.method === "session/update" && isObject(frame.params) && isObject(frame.params.update) ? frame.params.update : undefined;
    if (!update || typeof update.toolCallId !== "string" || !String(update.sessionUpdate).startsWith("tool_call")) return undefined;
    const known = calls.get(update.toolCallId);
    const tool = known ? undefined : toolOfCall(spec, update);
    const call = known ?? (tool?.kind === "toolbox" ? { name: tool.name, args: {} } : undefined);
    if (!call) return undefined;
    const input = inputOf(update);
    if (input && Object.keys(input).length > 0) call.args = input;
    calls.set(update.toolCallId, call);
    return update.status === "completed" ? call : undefined;
  };
}

/** The tool box as an MCP server in a frame Kinemate sent: its Python and its run folder, which a test names its own way, as `<any>`. */
export function anyServer(server: Record<string, unknown>): Record<string, unknown> {
  const anyRunFolder = (arg: unknown) => (typeof arg === "string" && arg.startsWith("<workspace>") ? "<workspace><any>" : arg);
  return { ...server, command: "<any>", ...(Array.isArray(server.args) && { args: server.args.map(anyRunFolder) }) };
}

/** Folders inside the run's folder, with any separator, so a test on Windows sends the same. */
export function anySeparator(value: unknown): unknown {
  if (typeof value === "string") return value.startsWith("<workspace>") ? value.replace(/[\\/]/g, "<any>") : value;
  if (Array.isArray(value)) return value.map(anySeparator);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, anySeparator(item)]));
  return value;
}

/**
 * A frame Kinemate sent, its folders with any separator, and a copy of its params with Kinemate's
 * version as `<any>`, for a protocol to hide more of its own in. No params: nothing to hide.
 */
export function sentFrame(sent: Record<string, unknown>): { frame: Record<string, unknown>; params?: Record<string, unknown> } {
  const frame = anySeparator(sent) as Record<string, unknown>;
  if (!isObject(frame.params)) return { frame };
  const params = { ...frame.params };
  if (isObject(params.clientInfo)) params.clientInfo = { ...params.clientInfo, version: "<any>" };
  return { frame, params };
}

/** Kinemate's own words and this computer's programs in a frame it sends, as `<any>`: a test sends its own. */
function hideOwn(sent: Record<string, unknown>): Record<string, unknown> {
  const { frame, params } = sentFrame(sent);
  if (!params) return frame;
  if (Array.isArray(params.prompt)) params.prompt = "<any>";
  if (Array.isArray(params.mcpServers)) params.mcpServers = params.mcpServers.map((server) => (isObject(server) ? anyServer(server) : server));
  const meta = isObject(params._meta) ? params._meta : undefined;
  if (meta) params._meta = hideInstructions(meta);
  return { ...frame, params };
}

/** Kinora's instructions inside `_meta`, wherever a program takes them, as `<any>`. */
function hideInstructions(meta: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(meta).map(([key, value]) => [key, key === "append" && typeof value === "string" ? "<any>" : isObject(value) ? hideInstructions(value) : value]));
}
