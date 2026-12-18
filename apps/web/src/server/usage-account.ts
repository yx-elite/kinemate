import { adapterFor, capabilitiesOf, type Connection } from "@kinemate/ai";
import type { PlanUsage, ProviderKind, UsageAccount } from "@kinemate/schema";
import { loadSettings } from "@kinemate/workspace";
import { yourConnection } from "./ai-runs";

/** How long a read of the plan is kept. The side panel asks once a minute, and when the window comes back. */
const KEEP_MS = 60_000;

const kept: { program?: string; at: number; plan?: Promise<PlanUsage | null> } = { at: 0 };

/**
 * Your plan, its limits and the account it belongs to, read from the AI's program, such as your
 * Claude Code, at most once a minute. Null for a way with no plan, such as an API key, before the AI
 * is set up, or when it can't answer: the screens then show the limits the newest run saw.
 */
export async function usageAccount(): Promise<UsageAccount> {
  const { provider } = await loadSettings();
  if (!provider) return { provider: null, planLimit: false, plan: null };
  // How the AI is reached may decide it, such as Codex on a ChatGPT plan or on an API key.
  const connection = await yourConnection().catch(() => undefined);
  const planLimit = connection ? capabilitiesOf(connection).planLimit : hasPlanLimit(provider.kind);
  return { provider: provider.kind, planLimit, plan: planLimit && connection ? await planUsage(connection) : null };
}

/** True when this way to the AI usually runs on a plan with limits Kinemate can show. */
export function hasPlanLimit(kind: ProviderKind): boolean {
  return adapterFor(kind).capabilities.planLimit;
}

async function planUsage(connection: Connection): Promise<PlanUsage | null> {
  const adapter = adapterFor(connection.kind);
  if (!adapter.readPlan) return null;
  let plan = kept.plan;
  if (!plan || kept.program !== connection.program || Date.now() - kept.at > KEEP_MS) {
    plan = adapter.readPlan(connection).catch((error: unknown) => {
      console.error("Kinemate couldn't read your plan:", error);
      // Asked again next time: the program may only have been busy updating.
      kept.at = 0;
      return null;
    });
    Object.assign(kept, { program: connection.program, at: Date.now(), plan });
  }
  return plan;
}
