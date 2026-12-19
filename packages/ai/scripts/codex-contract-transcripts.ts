// Writes the transcripts the Codex adapter's contract plays (src/codex/contract.test.ts), as
// packages/ai/test/codex/contract/codex-<version>-<case>.ndjson, by running a real Codex against a
// stand-in model service on this computer (scripts/stand-in-model.ts). No AI is asked, nothing
// is paid, and no sign-in is needed: Codex runs on the stand-in as on a provider of your own.
//
//   pnpm --filter @kinemate/ai contract:codex -- --program <path to codex>
//
// Without Codex installed, `pnpm dlx @openai/codex --version` downloads it once; point --program at
// the program it unpacked. Run it again after a change to the adapter, and commit what it writes.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { codexTranscriptOf } from "../src/codex/recording.ts";
import { type CodexConnection, startCodexRun } from "../src/codex/run.ts";
import { CONTRACT_WORDS } from "../src/testing/contract.ts";
import { SHARED_CHAT } from "../src/testing/shared-chat.ts";
import { programFromArgs, recordContract } from "./contract-recorder.ts";
import { message, toolboxCall } from "./stand-in-model.ts";

const { program, version, args } = await programFromArgs("contract:codex -- --program <path to codex>");
const SAID = message("msg_1", CONTRACT_WORDS.said);

await recordContract<CodexConnection>({
  provider: "codex",
  version,
  folder: "codex",
  api: "responses",
  // A model the stand-in doesn't know would change the tools Codex offers.
  model: "gpt-6.2-sol",
  scripts: {
    "one turn": [[{ events: SAID }]],
    "two turns": [[{ events: SAID }], [{ events: SAID }]],
    stop: [[{ events: [...message("msg_1", "Looking at the parts."), ...message("msg_2", "The rod sits on")], hang: 7 }]],
    question: [[{ events: toolboxCall("ctc_1", "ask_engineer", CONTRACT_WORDS.question) }, { events: SAID }]],
    "shared chat": [[...SHARED_CHAT.calls.map(({ name, args }, at) => ({ events: toolboxCall(`ctc_${at + 1}`, name, args) })), { events: message("msg_1", SHARED_CHAT.said) }]],
    failed: [[{ status: 400, body: { error: { type: "invalid_request_error", message: CONTRACT_WORDS.failed } } }]],
    "usage limit": [[{ status: 429, body: { error: { type: "usage_limit_reached", message: "You have hit your usage limit.", plan_type: "plus", resets_in_seconds: 3600 } } }]],
  },
  async prepare(root, url) {
    const yourHome = path.join(root, "your-codex");
    await mkdir(yourHome, { recursive: true });
    await writeFile(path.join(yourHome, "config.toml"), `model_provider = "stand-in"\n\n[model_providers.stand-in]\nname = "Stand-in"\nbase_url = "${url}"\nwire_api = "responses"\n`);
  },
  connect: (root, onFrame) => ({ kind: "codex", program, yourHome: path.join(root, "your-codex"), account: "provider", onFrame }),
  start: startCodexRun,
  transcript: codexTranscriptOf,
  firstWords: "item/agentMessage/delta",
  only: args.scenario as string | undefined,
});
