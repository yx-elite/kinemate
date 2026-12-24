import { CHECK_STEPS } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { Adapter } from "../adapter.ts";
import { CODEX_KEY, CODEX_LOGIN, codexCheck, codexReady, codexWay, findCodex } from "./checks.ts";
import { CODEX } from "./home.ts";
import { readAccount, readCodexPlan, readModels, withCodex } from "./probe.ts";
import { type CodexConnection, codexCapabilities, forgetCodexThread, startCodexRun } from "./run.ts";

const PROBE_MS = 30_000;
/** How long the way Codex is signed in is kept: `connect` runs before every run and every read of the plan. */
const KEEP_MS = 60_000;
let kept: { at: number; program: string; yourHome: string; connection: Promise<CodexConnection> } | undefined;

/**
 * Your own Codex, through its app server (`codex app-server`). How it reaches the AI (your ChatGPT
 * plan, an API key, or a provider of your own) decides what it can do, so the capabilities come
 * with each connection (`capabilitiesFor`). `capabilities` are those of a ChatGPT plan. With an OpenAI
 * API key saved in Kinemate's keychain, it runs with that key instead of Codex's own sign-in.
 */
export function codexAdapter(): Adapter<CodexConnection> {
  return {
    kind: "codex",
    capabilities: codexCapabilities("chatgpt"),
    capabilitiesFor: ({ account }) => codexCapabilities(account),
    keySecret: CODEX_KEY,
    checks: CHECK_STEPS.codex,
    check: (step, { apiKey }) => codexCheck(step, apiKey),
    async status() {
      const way = await codexWay();
      const ready = await codexReady("signed-in", way);
      if ("ok" in ready) return { state: "problem", kind: "codex", check: ready };
      return { state: "ready", kind: "codex", version: ready.version, via: way.apiKey ? "key" : "sign-in", ...(ready.email && { account: ready.email }), ...(ready.runsOn && { runsOn: ready.runsOn }) };
    },
    async connect() {
      const program = await findCodex();
      if (!program) return { missing: t("ai.run.installFirst", { program: CODEX }) };
      const { yourHome, apiKey } = await codexWay();
      // With your key there is nothing to ask Codex: it runs on OpenAI with the key.
      if (apiKey) return { kind: "codex", program, yourHome, account: "api-key", via: "key", apiKey };
      if (!kept || kept.program !== program || kept.yourHome !== yourHome || Date.now() - kept.at > KEEP_MS) {
        const connection = withCodex(program, { yourHome }, PROBE_MS, async ({ peer, prepared }) => {
          const { account } = await readAccount(peer);
          return { kind: "codex" as const, program, yourHome, account, via: "sign-in" as const, ...(prepared.provider && { provider: prepared.provider }) };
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
      return { missing: t("ai.run.signInFirst", { program: CODEX, command: CODEX_LOGIN }) };
    },
    listModels: (connection) => withCodex(connection.program, connection, PROBE_MS, ({ peer }) => readModels(peer)),
    startRun: startCodexRun,
    forgetSession: forgetCodexThread,
    readPlan: (connection) => (connection.account === "chatgpt" ? withCodex(connection.program, connection, PROBE_MS, ({ peer }) => readCodexPlan(peer)) : Promise.resolve(null)),
  };
}
