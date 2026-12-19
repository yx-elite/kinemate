import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { programOf } from "../acp/test-helpers.ts";
import { adapterContract, playedFakes, stopsBeforeStart } from "../testing/contract.ts";
import { PYTHON } from "../testing/index.ts";
import { codexAdapter } from "./adapter.ts";
import { startCodexRun } from "./run.ts";

// The transcripts were recorded from a real Codex on a stand-in model (scripts/codex-contract-transcripts.ts).
const played = await playedFakes(fileURLToPath(new URL("../../test/codex/contract/", import.meta.url)));

adapterContract("Codex", {
  adapter: codexAdapter(),
  python: PYTHON,
  optOut: { permission: "Kinora may use only the tool box and the web. Codex's own shell and file changes are refused without asking, so nothing is asked (see run.test.ts)." },
  async prepare(scenario, place, turn) {
    const fake = await played.fake("codex", scenario, place, turn);
    const yourHome = path.join(place.folder, "your-codex");
    await mkdir(yourHome, { recursive: true });
    return { kind: "codex" as const, ...fake, yourHome, account: "chatgpt" as const };
  },
  seen: played.seen,
});

stopsBeforeStart("Codex", (folder, fake) =>
  startCodexRun({ python: PYTHON, folder, message: "What moves here?", model: "", quietLimitMs: 60_000, onEvent: () => {} }, { kind: "codex", program: programOf(fake), yourHome: path.dirname(folder), account: "chatgpt" }),
);
