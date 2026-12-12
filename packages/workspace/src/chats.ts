import path from "node:path";
import { type Chat, ChatHead, type ChatListed, nameProblem, RunEvent } from "@kinemate/schema";
import { z } from "zod";
import { ChatNotFoundError } from "./errors.ts";
import { readFolder } from "./fs/read-folder.ts";
import { appendJsonLine, readJsonLines } from "./fs/json-lines.ts";
import { settingsFolder } from "./settings-store.ts";

/** A run's id, which names its chat file. */
const RunId = z.uuid();

/**
 * The chats of one module on this computer, next to settings.json, never in the workspace:
 * chats/<workspace id>/<module id>/. Each run's chat is <run id>.jsonl in it.
 */
function chatsFolder(workspaceId: string, moduleId: string): string {
  return path.join(settingsFolder(), "chats", workspaceId, moduleId);
}

/** A chat file, or undefined for ids that could reach outside its folder. */
function chatFile(workspaceId: string, moduleId: string, runId: string): string | undefined {
  if (nameProblem(workspaceId) || nameProblem(moduleId) || !RunId.safeParse(runId).success) return undefined;
  return path.join(chatsFolder(workspaceId, moduleId), `${runId}.jsonl`);
}

export type ChatWriter = {
  /** Adds one event at the end of the chat, after every one added before it. */
  add(event: RunEvent): Promise<void>;
};

/**
 * Starts the chat of run `runId`, a new uuid, with its first line, and gives what adds each event
 * the moment it happens. So a crash keeps the chat up to that point.
 */
export async function startChat(workspaceId: string, moduleId: string, runId: string, head: ChatHead): Promise<ChatWriter> {
  const file = chatFile(workspaceId, moduleId, runId);
  if (!file) throw new ChatNotFoundError();
  await appendJsonLine(file, ChatHead.parse(head));
  return writer(file);
}

/** Adds to a chat that was started before, such as the end of a run the app closed in the middle of. */
export function continueChat(workspaceId: string, moduleId: string, runId: string): ChatWriter {
  const file = chatFile(workspaceId, moduleId, runId);
  if (!file) throw new ChatNotFoundError();
  return writer(file);
}

function writer(file: string): ChatWriter {
  let queue = Promise.resolve();
  return {
    add(event) {
      const added = queue.then(() => appendJsonLine(file, RunEvent.parse(event)));
      // One line that failed to land never holds back the ones after it.
      queue = added.catch(() => {});
      return added;
    },
  };
}

/** The module's chats on this computer, newest first, by their first lines. */
export async function listChats(workspaceId: string, moduleId: string): Promise<ChatListed[]> {
  if (nameProblem(workspaceId) || nameProblem(moduleId)) return [];
  const names = (await readFolder(chatsFolder(workspaceId, moduleId))).map((entry) => entry.name);
  const listed = await Promise.all(
    names.map(async (name) => {
      const id = name.endsWith(".jsonl") ? name.slice(0, -".jsonl".length) : "";
      const file = chatFile(workspaceId, moduleId, id);
      const [head] = file ? await readJsonLines(file, z.unknown()) : [];
      const parsed = ChatHead.safeParse(head);
      return parsed.success ? [listedHead(id, parsed.data)] : [];
    }),
  );
  return listed.flat().sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** One chat on this computer: its first line and its events. Fails with `ChatNotFoundError` when there is none. */
export async function readChat(workspaceId: string, moduleId: string, runId: string): Promise<Chat> {
  const file = chatFile(workspaceId, moduleId, runId);
  const [head, ...events] = file ? await readJsonLines(file, z.unknown()) : [];
  const parsed = ChatHead.safeParse(head);
  if (!parsed.success) throw new ChatNotFoundError();
  return { head: listedHead(runId, parsed.data), events: events.flatMap((event) => RunEvent.safeParse(event).data ?? []) };
}

function listedHead(id: string, { format: _, ...head }: ChatHead): ChatListed {
  return { id, ...head };
}
