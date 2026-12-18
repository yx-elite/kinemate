import type { TranscriptHeader } from "../testing/transcript.ts";
import { type RecordedFrame, sentFrame, transcriptOf } from "../acp/recording.ts";
import { isObject } from "../program-lines.ts";
import { TOOLBOX } from "../tools.ts";

/** The rules the recorder cleans a Codex run by, written into the transcript's note. */
export const CODEX_CLEANING =
  "Cleaned by the recorder: the run's folder is <workspace>; your home folder is ~ and this computer's name <host>; ids are numbered; Kinora's instructions, the message, the model, Python's path and Kinemate's version are <any>; the git folder Codex ran in, your email and your plan's name are left out; texts are cut to 400 characters, and lists inside a tool's input or answer to 3 items; waits are cut to 20 ms.";

/** Notifications that say nothing a run reads, and may name this computer. */
const SKIPPED = new Set(["remoteControl/status/changed", "thread/readState/changed", "thread/status/changed"]);

/** Fields of Codex's that name you: the git folder it ran in (with its remote), your email and your plan. */
const PERSONAL: Record<string, unknown> = { gitInfo: null, email: "<email>", planType: null };

/** A frame from Codex with the fields that name you (`PERSONAL`) blanked, wherever they sit. */
function hidePersonal(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(hidePersonal);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key in PERSONAL && item !== null ? PERSONAL[key] : hidePersonal(item)]));
}

/** The run folder, which a test names its own way. */
const anyRunFolder = (arg: unknown) => (typeof arg === "string" && arg.startsWith("<workspace>") ? "<workspace><any>" : arg);

/** Kinemate's own words, model and programs in a frame it sends to Codex, as `<any>`: a test sends its own. */
function hideOwn(sent: Record<string, unknown>): Record<string, unknown> {
  const { frame, params } = sentFrame(sent);
  if (!params) return frame;
  if (typeof params.developerInstructions === "string") params.developerInstructions = "<any>";
  if (typeof params.model === "string") params.model = "<any>";
  if (Array.isArray(params.input)) params.input = "<any>";
  if (isObject(params.config)) {
    params.config = Object.fromEntries(Object.entries(params.config).map(([key, server]) => [key, key.startsWith("mcp_servers.") && isObject(server) ? { ...server, command: "<any>", ...(Array.isArray(server.args) && { args: server.args.map(anyRunFolder) }) } : server]));
  }
  return { ...frame, params };
}

/** The tool box's tool a frame says was called: Codex's `item/completed` of a tool box call. */
function toolCall(frame: Record<string, unknown>): { name: string; args: Record<string, unknown> } | undefined {
  const item = frame.method === "item/completed" && isObject(frame.params) && isObject(frame.params.item) ? frame.params.item : undefined;
  if (item?.type !== "mcpToolCall" || item.server !== TOOLBOX || typeof item.tool !== "string") return undefined;
  // A call refused before it ran never reached the tool box.
  if (item.status === "failed" && !item.result) return undefined;
  return { name: item.tool, args: isObject(item.arguments) ? item.arguments : {} };
}

/**
 * The transcript of a Codex run, cleaned (`CODEX_CLEANING`). Every call of the tool box's tools
 * becomes a `tool` line before Codex says it is done, so the fake program calls the real tool box as
 * Codex did. `ids` numbers ids the same way across the turns of one chat.
 */
export function codexTranscriptOf(frames: readonly RecordedFrame[], root: string, header: Omit<TranscriptHeader, "type" | "protocol">, folder: string, ids = new Map<string, string>()): string {
  const cleaned = frames.map((recorded) => (recorded.direction === "receive" ? { ...recorded, frame: hidePersonal(recorded.frame) } : recorded));
  return transcriptOf(cleaned, root, header, folder, { protocol: "codex-app-server", ids, hide: hideOwn, toolCall, skip: (frame) => SKIPPED.has(String(frame.method)) });
}
