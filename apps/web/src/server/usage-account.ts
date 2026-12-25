import { adapterFor, aiChanges, capabilitiesOf, type Connection } from "@kinemate/ai";
import type { PlanUsage, ProviderKind, UsageAccount, UsageStart } from "@kinemate/schema";
import { loadSettings, usageSummary } from "@kinemate/workspace";
import { connectionOf } from "./ai-runs";

/** How long a read of the plan is kept. The side panel asks once a minute, and when the window comes back. */
const KEEP_MS = 60_000;

/** The newest read of each AI's plan, by its way and program, so a read of one AI never takes the place of another's still on its way. */
const kept = new Map<string, { at: number; changes: number; plan: Promise<PlanUsage | null> }>();

/**
 * Your plan, its limits and the account it belongs to, read from the AI's program, such as your
 * Claude Code, at most once a minute, and again once Settings may have changed the way it runs
 * (`aiChanges`). Null for a way with no plan, such as an API key, before the AI
 * is set up, or when it can't answer: the screens then show the limits the newest run saw.
 */
export async function usageAccount(): Promise<UsageAccount> {
  const changes = aiChanges();
  const { provider } = await loadSettings();
  if (!provider) return { provider: null, planLimit: false, plan: null, withKey: false, exactCost: true };
  const { connection, ...way } = await wayOf(provider.kind);
  return { provider: provider.kind, ...way, plan: way.planLimit && connection ? await planUsage(connection, changes) : null };
}

/**
 * What Settings › AI draws first for the AI you chose: how it is paid for and its runs added up,
 * without its plan, which only its program can read. So the page is drawn as it is, never as the AI
 * usually is and then turned.
 */
export async function usageStart(kind: ProviderKind): Promise<UsageStart> {
  const at = Date.now();
  const [{ planLimit, withKey, exactCost }, summary] = await Promise.all([wayOf(kind), usageSummary(new Date(at), kind)]);
  return { provider: kind, planLimit, withKey, exactCost, summary, at };
}

/** How `kind` is paid for. How the AI is reached may decide it, such as Codex on a ChatGPT plan or on an API key. */
async function wayOf(kind: ProviderKind) {
  const connection = await connectionOf(kind).catch(() => undefined);
  const can = connection ? capabilitiesOf(connection) : adapterFor(kind).capabilities;
  return { connection, planLimit: can.planLimit, withKey: connection ? !!connection.apiKey : kind === "api-key", exactCost: can.exactCost };
}

async function planUsage(connection: Connection, changes: number): Promise<PlanUsage | null> {
  const adapter = adapterFor(connection.kind);
  if (!adapter.readPlan) return null;
  const key = `${connection.kind}\n${connection.program}`;
  const last = kept.get(key);
  if (last?.changes === changes && Date.now() - last.at <= KEEP_MS) return last.plan;
  const plan = adapter.readPlan(connection).catch((error: unknown) => {
    console.error("Kinemate couldn't read your plan:", error);
    // Asked again next time: the program may only have been busy updating.
    if (kept.get(key)?.plan === plan) kept.delete(key);
    return null;
  });
  kept.set(key, { at: Date.now(), changes, plan });
  return plan;
}
