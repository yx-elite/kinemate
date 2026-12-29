import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { type Chat, ChatHead, type ChatListed, ModuleFile, nameProblem, RunEvent, sumPrices, WorkspaceFile } from "@kinemate/schema";
import { z } from "zod";
import { ChatNotFoundError, NotAWorkspaceError } from "./errors.ts";
import { fileCache } from "./fs/file-cache.ts";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { appendJsonLine, readJsonLines } from "./fs/json-lines.ts";
import { localChatsFolder, modulePaths, workspacePaths } from "./paths.ts";
import { findWorkspacePath, idOnList } from "./recent.ts";
import { settingsFolder } from "./settings-store.ts";

/** A chat's id, which names its file. */
const RunId = z.uuid();

/**
 * The chats of one module on this computer, next to settings.json, never in the workspace:
 * chats/<workspace id>/<module id>/. Each chat is <chat id>.jsonl in it, with every turn's run.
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
 * Starts the chat `runId`, a new uuid, with its first line, and gives what adds each event the
 * moment it happens. So a crash keeps the chat up to that point.
 */
export async function startChat(workspaceId: string, moduleId: string, runId: string, head: ChatHead): Promise<ChatWriter> {
  const file = chatFile(workspaceId, moduleId, runId);
  if (!file) throw new ChatNotFoundError();
  await appendJsonLine(file, ChatHead.parse(head));
  return writer(file);
}

/** Adds to a chat that was started before: its next turn, or the end of a run the app closed in the middle of. */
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

/**
 * Reads which module is in the folder now, and gives what tells whether a chat is about it. A chat isn't when its
 * module was deleted, by anyone or by hand, and another was made in the same folder. It counts as about it when
 * nobody can tell: an older chat doesn't say when its module was made, nor does a folder that is away.
 */
export async function aboutModuleNow(root: string, moduleId: string): Promise<(chat: Pick<ChatHead, "moduleMadeAt">) => boolean> {
  const module = await readJson(modulePaths(root, moduleId).file, ModuleFile).catch(() => undefined);
  return ({ moduleMadeAt }) => !module || !moduleMadeAt || moduleMadeAt === module.createdAt;
}

/** Per-file chat summaries cached by file stamp so listing chats doesn't re-parse unchanged JSONL history. */
const chatSummaryCache = fileCache<ChatListed>("kinemate.chats.summary", 256);

/** The module's chats on this computer, newest first, by their first lines. */
export async function listChats(workspaceId: string, moduleId: string): Promise<ChatListed[]> {
  if (nameProblem(workspaceId) || nameProblem(moduleId)) return [];
  const names = (await readFolder(chatsFolder(workspaceId, moduleId))).map((entry) => entry.name);
  const listed = await Promise.all(
    names.map(async (name) => {
      const id = name.endsWith(".jsonl") ? name.slice(0, -".jsonl".length) : "";
      const file = chatFile(workspaceId, moduleId, id);
      if (!file) return [];
      const summary = await chatSummaryCache.read(file, async () => {
        const [head, ...events] = await readJsonLines(file, z.unknown());
        const parsed = ChatHead.safeParse(head);
        if (!parsed.success) return undefined;
        const ended = endedOf(events.flatMap((event) => RunEvent.safeParse(event).data ?? []));
        return { ...listedHead(id, parsed.data), ...(ended && { ended }) };
      });
      return summary ? [summary] : [];
    }),
  );
  const root = await findWorkspacePath(workspaceId).catch(() => undefined);
  const about = root === undefined ? () => true : await aboutModuleNow(root, moduleId);
  return listed.flat().filter(about).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** One chat on this computer: its first line and its events. Fails with `ChatNotFoundError` when there is none. */
export async function readChat(workspaceId: string, moduleId: string, runId: string): Promise<Chat> {
  const file = chatFile(workspaceId, moduleId, runId);
  const [head, ...events] = file ? await readJsonLines(file, z.unknown()) : [];
  const parsed = ChatHead.safeParse(head);
  if (!parsed.success) throw new ChatNotFoundError();
  return { head: listedHead(runId, parsed.data), events: events.flatMap((event) => RunEvent.safeParse(event).data ?? []) };
}

/** Deletes one chat on this computer. Fails with `ChatNotFoundError` when there is none. */
export async function deleteChat(workspaceId: string, moduleId: string, runId: string): Promise<void> {
  const file = chatFile(workspaceId, moduleId, runId);
  if (!file) throw new ChatNotFoundError();
  try {
    await retryWhileBusy(() => rm(file));
    chatSummaryCache.delete(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new ChatNotFoundError();
    throw error;
  }
}

/**
 * Chat `runId` of the module in the workspace folder `root`, on this computer, or its newest chat
 * without one. Undefined when there is none, and fails when the workspace can't be read, such as on
 * a network drive that is away. For a helper that started again and goes on with the chat the page shows.
 */
export async function readModuleChat(root: string, moduleId: string, runId?: string): Promise<Chat | undefined> {
  const workspace = await readJson(workspacePaths(root).file, WorkspaceFile);
  if (!workspace) throw new NotAWorkspaceError(root);
  const workspaceId = await idOnList(root, workspace.id);
  const id = runId ?? (await listChats(workspaceId, moduleId))[0]?.id;
  const chat = id === undefined ? undefined : await readChat(workspaceId, moduleId, id).catch(() => undefined);
  return chat && (await aboutModuleNow(root, moduleId))(chat.head) ? chat : undefined;
}

/**
 * The folder Claude Code works in for chat `runId`, made if it isn't there yet. Every turn of the
 * chat gets the same one: Claude Code keeps its sessions by folder, so the next turn finds the
 * session the last one left.
 */
export async function makeChatFolder(runId: string): Promise<string> {
  const folder = chatFolder(runId);
  if (folder === undefined) throw new ChatNotFoundError();
  await mkdir(folder, { recursive: true });
  return folder;
}

/** The folder of chat `runId`, without making it, or undefined for an id that could reach outside its folder. */
export function chatFolder(runId: string): string | undefined {
  return RunId.safeParse(runId).success ? path.join(localChatsFolder(), runId) : undefined;
}

/** Deletes the folder Claude Code worked in for chat `runId`, once the chat is gone. Nothing happens when there is none. */
export async function removeChatFolder(runId: string): Promise<void> {
  const folder = chatFolder(runId);
  if (folder) await retryWhileBusy(() => rm(folder, { recursive: true, force: true }));
}

/** How the newest turn ended, once it has, with the time and cost of every turn added up. */
function endedOf(events: readonly RunEvent[]): ChatListed["ended"] {
  const ends = events.flatMap((event) => (event.type === "end" ? [event] : []));
  const last = events.findLast((event) => event.type === "end" || event.type === "turn");
  if (last?.type !== "end") return undefined;
  return { end: last.end, seconds: ends.reduce((sum, end) => sum + end.seconds, 0), ...sumPrices(ends) };
}

function listedHead(id: string, { format: _, ...head }: ChatHead): ChatListed {
  return { id, ...head };
}
