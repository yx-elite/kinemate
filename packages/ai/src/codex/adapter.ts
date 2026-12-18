import { CHECK_STEPS } from "@kinemate/schema";
import type { Adapter } from "../adapter.ts";
import { codexCheck, codexReady, findCodex } from "./checks.ts";
import { yourCodexHome } from "./home.ts";
import { readAccount, readCodexPlan, readModels, withCodex } from "./probe.ts";
import { type CodexConnection, codexCapabilities, forgetCodexThread, startCodexRun } from "./run.ts";

const PROBE_MS = 30_000;
/** How long the way Codex is signed in is kept: `connect` runs before every run and every read of the plan. */
const KEEP_MS = 60_000;
let kept: { at: number; program: string; yourHome: string; connection: Promise<CodexConnection> } | undefined;

/**
 * Your own Codex, through its app server (`codex app-server`). How it reaches the AI (your ChatGPT
 * plan, an API key, or a provider of your own) decides what it can do, so the capabilities come
 * with each connection (`capabilitiesFor`). `capabilities` are those of a ChatGPT plan.
 */
export function codexAdapter(): Adapter<CodexConnection> {
  return {
    kind: "codex",
    capabilities: codexCapabilities("chatgpt"),
    capabilitiesFor: ({ account }) => codexCapabilities(account),
    checks: CHECK_STEPS.codex,
    check: (step) => codexCheck(step),
    async status() {
      const ready = await codexReady("signed-in");
      if ("ok" in ready) return { state: "problem", kind: "codex", check: ready };
      return { state: "ready", kind: "codex", version: ready.version, ...(ready.email && { account: ready.email }), ...(ready.runsOn && { runsOn: ready.runsOn }) };
    },
    async connect() {
      const program = await findCodex();
      if (!program) return { missing: "Kinemate can't find Codex on this computer. Install it, then try again." };
      const yourHome = yourCodexHome();
      if (!kept || kept.program !== program || kept.yourHome !== yourHome || Date.now() - kept.at > KEEP_MS) {
        const connection = withCodex(program, yourHome, PROBE_MS, async ({ peer, prepared }) => {
          const { account } = await readAccount(peer);
          return { kind: "codex" as const, program, yourHome, account, ...(prepared.provider && { provider: prepared.provider }) };
        });
        kept = { at: Date.now(), program, yourHome, connection };
        // Asked again next time: Codex may only have been busy.
        connection.catch(() => (kept = undefined));
      }
      const asked = kept.connection;
      const connection = await asked;
      if (connection.account !== "signed-out") return connection;
      // Never kept: once you sign in, the next run must see it.
      if (kept?.connection === asked) kept = undefined;
      return { missing: "Codex is installed, but you are not signed in. Open a terminal, run codex login, then try again." };
    },
    listModels: ({ program, yourHome }) => withCodex(program, yourHome, PROBE_MS, ({ peer }) => readModels(peer)),
    startRun: startCodexRun,
    forgetSession: forgetCodexThread,
    readPlan: ({ program, yourHome, account }) => (account === "chatgpt" ? withCodex(program, yourHome, PROBE_MS, ({ peer }) => readCodexPlan(peer)) : Promise.resolve(null)),
  };
}

