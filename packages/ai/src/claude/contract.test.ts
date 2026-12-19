import { readFile } from "node:fs/promises";
import path from "node:path";
import { adapterContract, CONTRACT_WORDS, type ContractCase, heardText } from "../testing/contract.ts";
import { SHARED_CHAT } from "../testing/shared-chat.ts";
import { claudeAdapter } from "./adapter.ts";
import { FAKE_CLAUDE, PYTHON, playScript, type Script, useFakeClaude } from "./test-helpers.ts";

/** What the stand-in Claude Code plays for each case of the contract. */
const SCRIPTS: Record<ContractCase, Script> = {
  "one turn": { steps: [{ say: CONTRACT_WORDS.said }] },
  "two turns": { steps: [{ say: CONTRACT_WORDS.said }] },
  stop: { steps: [{ say: "Looking at the stopper" }, { hang: true }] },
  question: { steps: [{ call: "ask_engineer", args: CONTRACT_WORDS.question }] },
  permission: { steps: [{ permission: "Bash", input: { command: "ls" } }] },
  failed: { steps: [], end: "error", error: CONTRACT_WORDS.failed },
  "usage limit": { steps: [{ limit: { status: "rejected", rateLimitType: "five_hour", resetsAt: 1_800_000_000 } }], end: "limit" },
  crash: { steps: [{ say: "Looking at the stopper" }, { crash: "Claude Code crashed." }] },
  "hang at start": { steps: [], hangAtStart: true },
  "shared chat": { steps: [...SHARED_CHAT.calls.map(({ name, args }) => ({ call: name, args })), { say: SHARED_CHAT.said }] },
};

useFakeClaude();

/** One line the stand-in wrote down in a run (`FAKE_CLAUDE_RUN_RECORD`). */
type Noted = { system?: string[]; prompt?: string; tool?: string; args?: Record<string, unknown>; failed?: boolean };

adapterContract("Claude Code", {
  adapter: claudeAdapter("claude-code"),
  python: PYTHON,
  async prepare(scenario, { folder, chat }) {
    // Every turn of a chat keeps its session in the same place, as Claude Code keeps them by folder.
    await playScript(folder, SCRIPTS[scenario], path.join(path.dirname(chat), "sessions"));
    return { kind: "claude-code", program: FAKE_CLAUDE };
  },
  async seen({ folder, chat }) {
    const noted = (await readFile(path.join(folder, "run.jsonl"), "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Noted);
    const calls = noted.flatMap(({ tool, args, failed }) => (tool ? [{ name: tool, args: args ?? {}, failed: failed === true }] : []));
    return { heard: await heardText([noted[0]?.system, noted[0]?.prompt], chat), calls };
  },
});
