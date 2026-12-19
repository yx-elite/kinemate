import type { Provider, ProviderEntry, ProviderKind, ProviderStatus } from "@kinemate/schema";
import { KeychainError, readSecret } from "./keychain.ts";
import { problem } from "./problems.ts";
import { adapterFor } from "./registry.ts";

type KnownStatus = Exclude<ProviderStatus, { state: "not-chosen" }>;

const REMEMBER_MS = 60_000;
/** The last answer of each way to the AI. Settings shows them all, so each is remembered by itself. */
const remembered = new Map<ProviderKind, { at: number; status: Promise<KnownStatus> }>();

/** Called after every tick, so the next quiet status shows what the tick found. */
export function forgetQuietStatus(): void {
  remembered.clear();
}

/**
 * The status for the AI button: can the way you chose reach the AI (for Claude Code: is it
 * installed, and are you signed in or is a key saved)? It never asks the AI anything, and
 * remembers its answer for 60 s.
 */
export async function quietStatus(provider: Provider | null): Promise<ProviderStatus> {
  return provider ? statusOf(provider.kind) : { state: "not-chosen" };
}

function statusOf(kind: ProviderKind): Promise<KnownStatus> {
  const kept = remembered.get(kind);
  if (kept && Date.now() - kept.at < REMEMBER_MS) return kept.status;
  const adapter = adapterFor(kind);
  // A keychain that can't be read is the problem, never "no key saved", which would quietly use the program's own sign-in.
  const status = adapter.status().catch((error: unknown): KnownStatus => {
    if (error instanceof KeychainError) return { state: "problem", kind, check: problem(adapter.checks[1] ?? "signed-in", "keychain") };
    throw error;
  });
  remembered.set(kind, { at: Date.now(), status });
  // Asked again next time: only an answer is worth remembering.
  status.catch(() => remembered.get(kind)?.status === status && remembered.delete(kind));
  return status;
}

/**
 * One way to the AI as Settings lists it, chosen or not: the same quiet status, and whether a key
 * of its own is saved in the keychain. It asks the AI nothing.
 */
export async function providerEntry(kind: ProviderKind): Promise<ProviderEntry> {
  const secret = adapterFor(kind).keySecret;
  const [status, keySaved] = await Promise.all([statusOf(kind), secret ? readSecret(secret).then(Boolean, () => false) : false]);
  return { kind, status, takesKey: !!secret, keySaved };
}
