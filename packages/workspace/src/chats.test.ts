import { randomUUID } from "node:crypto";
import { appendFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { ChatHead, RunEvent } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { continueChat, deleteChat, listChats, readChat, startChat } from "./chats.ts";
import { ChatNotFoundError } from "./errors.ts";
import { useTempHome } from "./test-helpers.ts";

useTempHome();

const WORKSPACE = randomUUID();
const head = (startedAt: string, hint = ""): ChatHead => ({
  format: 1,
  startedAt,
  workspace: { id: WORKSPACE, name: "Line A" },
  module: { id: "infeed", name: "Infeed" },
  revision: "rev01",
  hint,
  find: true,
  adapter: "claude-code",
  model: "claude-opus-5-5",
});
const EVENTS: RunEvent[] = [
  { type: "text", text: "Looking at the conveyor." },
  { type: "tool", id: "t1", words: "Looking at the whole machine", paths: [] },
  { type: "tool-end", id: "t1", failed: false },
];

describe("chats", () => {
  it("keeps every event in order, in chats/<workspace>/<module>/<run>.jsonl next to settings.json", async () => {
    const id = randomUUID();
    const chat = await startChat(WORKSPACE, "infeed", id, head("2026-12-16T10:00:00.000Z", "pallets go left"));
    // Not awaited one by one: they still land in order.
    await Promise.all(EVENTS.map((event) => chat.add(event)));

    expect(await readdir(path.join(process.env.KINEMATE_HOME!, "chats", WORKSPACE, "infeed"))).toEqual([`${id}.jsonl`]);
    const read = await readChat(WORKSPACE, "infeed", id);
    expect(read.head).toEqual({ id, ...head("2026-12-16T10:00:00.000Z", "pallets go left"), format: undefined });
    expect(read.events).toEqual(EVENTS);
  });

  it("leaves out an event it doesn't know, as an older Kinemate does with the line of messages that wait", async () => {
    const id = randomUUID();
    const chat = await startChat(WORKSPACE, "labeller", id, head("2026-12-16T10:00:00.000Z"));
    await chat.add(EVENTS[0]);
    await appendFile(path.join(process.env.KINEMATE_HOME!, "chats", WORKSPACE, "labeller", `${id}.jsonl`), '{"type":"from-a-newer-kinemate"}\n');
    await chat.add({ type: "waiting", messages: [] });
    expect((await readChat(WORKSPACE, "labeller", id)).events).toEqual([EVENTS[0], { type: "waiting", messages: [] }]);
  });

  it("lists the module's chats newest first, by their first lines", async () => {
    const [older, newer] = [randomUUID(), randomUUID()];
    await startChat(WORKSPACE, "infeed", older, head("2026-12-15T10:00:00.000Z"));
    await startChat(WORKSPACE, "infeed", newer, head("2026-12-16T10:00:00.000Z"));
    await startChat(WORKSPACE, "gripper", randomUUID(), head("2026-12-17T10:00:00.000Z"));

    expect((await listChats(WORKSPACE, "infeed")).map((chat) => chat.id)).toEqual([newer, older]);
    expect(await listChats(randomUUID(), "infeed")).toEqual([]);
  });

  it("lists how each chat's run ended and what it cost, once it has", async () => {
    const [going, ended] = [randomUUID(), randomUUID()];
    await startChat(WORKSPACE, "press", going, head("2026-12-15T10:00:00.000Z"));
    const chat = await startChat(WORKSPACE, "press", ended, head("2026-12-16T10:00:00.000Z"));
    const tokens = { in: 1, out: 2, cacheRead: 3, cacheWrite: 4 };
    await chat.add({ type: "end", end: "done", seconds: 102, tokens, usd: 0.31, usdExact: true });

    const listed = await listChats(WORKSPACE, "press");
    expect(listed.map((found) => found.ended)).toEqual([{ end: "done", seconds: 102, runs: 1, usd: 0.31, estimated: 0, unpriced: 0 }, undefined]);
  });

  it("lists how a chat's newest turn ended, with the time and cost of all its turns", async () => {
    const id = randomUUID();
    const chat = await startChat(WORKSPACE, "stacker", id, head("2026-12-16T10:00:00.000Z"));
    const tokens = { in: 1, out: 2, cacheRead: 3, cacheWrite: 4 };
    await chat.add({ type: "turn", message: "", find: true, model: "claude-opus-5-5" });
    await chat.add({ type: "end", end: "done", seconds: 100, tokens, usd: 0.25, usdExact: true });
    await chat.add({ type: "turn", message: "which belt is faster?", find: false, model: "claude-opus-5-5" });

    expect((await listChats(WORKSPACE, "stacker"))[0]?.ended).toBeUndefined();
    await chat.add({ type: "end", end: "stopped", seconds: 20, tokens, usd: 0.5, usdExact: false });
    expect((await listChats(WORKSPACE, "stacker"))[0]?.ended).toEqual({ end: "stopped", seconds: 120, runs: 2, usd: 0.75, estimated: 1, unpriced: 0 });
  });

  it("counts a turn whose cost is unknown apart, never as $0", async () => {
    const id = randomUUID();
    const chat = await startChat(WORKSPACE, "sorter", id, head("2026-12-16T10:00:00.000Z"));
    const tokens = { in: 1, out: 2, cacheRead: 3, cacheWrite: 4 };
    await chat.add({ type: "end", end: "done", seconds: 10, tokens, usd: 0, usdExact: false, unpriced: true });

    expect((await listChats(WORKSPACE, "sorter"))[0]?.ended).toEqual({ end: "done", seconds: 10, runs: 1, usd: 0, estimated: 0, unpriced: 1 });
  });

  it("reads a chat from before turns as asking to find what moves", async () => {
    const id = randomUUID();
    const { find: _, ...old } = head("2026-12-16T10:00:00.000Z", "two belts");
    await startChat(WORKSPACE, "lifter", id, old as ChatHead);
    expect((await readChat(WORKSPACE, "lifter", id)).head.find).toBe(true);
  });

  it("keeps the chat up to a crash and goes on after it: only the line cut short is skipped", async () => {
    const id = randomUUID();
    const chat = await startChat(WORKSPACE, "infeed", id, head("2026-12-16T10:00:00.000Z"));
    await chat.add(EVENTS[0]);
    await appendFile(path.join(process.env.KINEMATE_HOME!, "chats", WORKSPACE, "infeed", `${id}.jsonl`), '{"type":"text","te');

    expect((await readChat(WORKSPACE, "infeed", id)).events).toEqual([EVENTS[0]]);
    await continueChat(WORKSPACE, "infeed", id).add(EVENTS[1]);
    expect((await readChat(WORKSPACE, "infeed", id)).events).toEqual([EVENTS[0], EVENTS[1]]);
  });

  it("fails with ChatNotFoundError for a chat that isn't here, or an id that could reach outside", async () => {
    await expect(readChat(WORKSPACE, "infeed", randomUUID())).rejects.toBeInstanceOf(ChatNotFoundError);
    await expect(readChat(WORKSPACE, "infeed", "../../settings")).rejects.toBeInstanceOf(ChatNotFoundError);
    await expect(readChat("..", "infeed", randomUUID())).rejects.toBeInstanceOf(ChatNotFoundError);
  });

  it("deletes one chat and leaves the others, and says so for one that isn't there", async () => {
    const kept = randomUUID();
    const gone = randomUUID();
    await startChat(WORKSPACE, "infeed", kept, head("2026-12-12T08:00:00.000Z", "kept"));
    await startChat(WORKSPACE, "infeed", gone, head("2026-12-12T09:00:00.000Z", "gone"));

    await deleteChat(WORKSPACE, "infeed", gone);

    expect((await listChats(WORKSPACE, "infeed")).map((chat) => chat.id)).not.toContain(gone);
    expect((await listChats(WORKSPACE, "infeed")).map((chat) => chat.id)).toContain(kept);
    await expect(deleteChat(WORKSPACE, "infeed", gone)).rejects.toBeInstanceOf(ChatNotFoundError);
    await expect(deleteChat(WORKSPACE, "infeed", "../settings")).rejects.toBeInstanceOf(ChatNotFoundError);
  });
});
