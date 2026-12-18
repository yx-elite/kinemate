import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { programOf } from "../acp/test-helpers.ts";
import { adapterContract, checkedFakes, contractTranscripts, stopsBeforeStart } from "../testing/contract.ts";
import { PYTHON, writeFakeProgram } from "../testing/index.ts";
import { codexAdapter } from "./adapter.ts";
import { startCodexRun } from "./run.ts";

// The transcripts were recorded from a real Codex on a stand-in model (scripts/codex-contract-transcripts.ts).
const transcriptFor = await contractTranscripts(fileURLToPath(new URL("../../test/codex/contract/", import.meta.url)));
const fakes = checkedFakes();

adapterContract("Codex", {
  adapter: codexAdapter(),
  python: PYTHON,
  optOut: { permission: "Kinora may use only the tool box and the web. Codex's own shell and file changes are refused without asking, so nothing is asked (see run.test.ts)." },
  async prepare(scenario, { folder, chat }, turn) {
    const answer =
      scenario === "hang at start"
        ? { hang: true }
        : { transcript: transcriptFor("codex", turn === 2 ? `${scenario}-2` : scenario), workspace: path.dirname(chat), ...(scenario === "crash" && { stderr: "Out of memory.\n" }) };
    const fake = await writeFakeProgram(folder, "codex", [answer]);
    fakes.push(fake);
    const yourHome = path.join(folder, "your-codex");
    await mkdir(yourHome, { recursive: true });
    return { kind: "codex", program: programOf(fake), yourHome, account: "chatgpt" };
  },
});

stopsBeforeStart("Codex", (folder, fake) =>
  startCodexRun({ python: PYTHON, folder, message: "What moves here?", model: "", timeLimitMs: 60_000, onEvent: () => {} }, { kind: "codex", program: programOf(fake), yourHome: path.dirname(folder), account: "chatgpt" }),
);
