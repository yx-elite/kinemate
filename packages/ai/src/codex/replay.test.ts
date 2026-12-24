import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, describe, expect, it } from "vitest";
import { programOf } from "../acp/test-helpers.ts";
import type { RunSettings } from "../adapter.ts";
import { contractTranscripts } from "../testing/contract.ts";
import { PYTHON, writeFakeProgram, writeRunFolder } from "../testing/index.ts";
import { startCodexRun } from "./run.ts";

// Turns recorded from a real Codex (test/codex/contract), changed a little and played back to the adapter.

const recorded = await contractTranscripts(fileURLToPath(new URL("../../test/codex/contract/", import.meta.url)));
const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

/** Plays one turn of a Codex chat from the text of a transcript. */
async function playTurn(transcript: string, more: Partial<RunSettings> = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "km-codex-turn-"));
  scratch.push(root);
  const [chat, folder, yourHome] = ["chat", "run", "your-codex"].map((name) => path.join(root, name)) as [string, string, string];
  for (const made of [chat, folder, yourHome]) await mkdir(made);
  await writeRunFolder(folder);
  await writeFile(path.join(root, "turn.ndjson"), transcript);
  const fake = await writeFakeProgram(root, "codex", [{ transcript: path.join(root, "turn.ndjson"), workspace: root }]);
  const events: RunEvent[] = [];
  const run = await startCodexRun(
    { python: PYTHON, folder, work: chat, message: "What moves here?", model: "opus", quietLimitMs: 60_000, ...more, onEvent: (event) => events.push(event) },
    { kind: "codex", program: programOf(fake), yourHome, account: "chatgpt" },
  );
  const end = await run.ended;
  return { events, end, mismatch: await fake.mismatch() };
}

describe("a Codex chat", () => {
  it("goes on after a first message with a line separator in it, as slides and documents paste them", async () => {
    const asked = "Stopper 1\u2028What moves here?";
    const turn = await readFile(recorded("codex", "two turns-2"), "utf8");
    // Codex tells the chat's first message again when the chat goes on.
    const preview = '"preview":"What moves here?"';
    expect(turn).toContain(preview);
    const thread = /"method":"thread\/resume","params":\{"threadId":"([^"]+)"/.exec(turn)?.[1];
    const { events, end, mismatch } = await playTurn(turn.replace(preview, `"preview":${JSON.stringify(asked)}`), { resume: thread, fresh: "The chat so far: …", message: "Stopper 2\u2028How far?", quietLimitMs: 10_000 });
    expect(end.end).toBe("done");
    expect(mismatch).toBeNull();
    expect(events).toContainEqual({ type: "text", text: "A stopper rises 25 mm." });
  }, 30_000);

  it("never ends at the quiet limit while Codex goes on writing, however long the message", async () => {
    const lines = (await readFile(recorded("codex", "one turn"), "utf8")).trim().split("\n");
    const at = lines.findIndex((line) => line.includes('"method":"item/agentMessage/delta"'));
    const piece = JSON.parse(lines[at]!) as { frame: { params: object } };
    const pieces = Array.from({ length: 10 }, (_, n) => JSON.stringify({ ...piece, afterMs: 500, frame: { ...piece.frame, params: { ...piece.frame.params, delta: `${n} ` } } }));
    const { events, end } = await playTurn([...lines.slice(0, at), ...pieces, ...lines.slice(at).filter((line) => !line.includes('"method":"item/agentMessage/delta"'))].join("\n"), { quietLimitMs: 3500 });
    expect(end.end).toBe("done");
    expect(events).toContainEqual({ type: "text", text: "0 1 2 3 4 5 6 7 8 9" });
  }, 20_000);
});
