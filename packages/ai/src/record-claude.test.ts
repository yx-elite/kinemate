import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { findClaudeCode } from "./find-claude-code.ts";
import { readTestQuestion } from "./read-errors.ts";
import { RECORDING, recordingText } from "./recording.ts";
import { holdTestConversation } from "./test-question.ts";

// @local: asks your real Claude Code the test question once (about US $0.0003 of your plan), and
// saves only the fields Kinemate reads. Run it after updating the Agent SDK or Claude Code:
// KINEMATE_RECORD_CLAUDE=1 pnpm exec vitest run packages/ai/src/record-claude.test.ts
it.skipIf(!process.env.KINEMATE_RECORD_CLAUDE)(
  "@local records the test question from your Claude Code",
  async () => {
    const program = await findClaudeCode();
    expect(program, "Claude Code must be installed").toBeTruthy();

    const conversation = await holdTestConversation(program!, "claude-code");
    const outcome = readTestQuestion(conversation.messages, "claude-code", conversation.stderr);
    console.log(`Answered in ${conversation.seconds.toFixed(1)} s`, outcome);
    expect(outcome.ok).toBe(true);

    await mkdir(path.dirname(RECORDING), { recursive: true });
    await writeFile(RECORDING, recordingText(conversation.messages));
  },
  60_000,
);
