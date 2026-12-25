import type { Provider, ProviderEntry, ProviderKind, ProviderStatus } from "@kinemate/schema";
import { locale } from "@kinemate/words";
import { KeychainError, readSecret } from "./keychain.ts";
import { problem } from "./problems.ts";
import { adapterFor } from "./registry.ts";

type KnownStatus = Exclude<ProviderStatus, { state: "not-chosen" }>;

const REMEMBER_MS = 60_000;
/** The last answer of each way to the AI, and the locale its words are in. Settings shows them all, so each is remembered by itself. */
const remembered = new Map<ProviderKind, { at: number; locale: string; status: Promise<KnownStatus> }>();

let changes = 0;
/**
 * Goes up with every tick, key and sign-in, after each of which an AI may run another way or on another account.
 * Whatever was read from an AI before the last one may no longer hold.
 */
export const aiChanges = (): number => changes;

/** Called after every tick, so the next quiet status shows what the tick found. */
export function forgetQuietStatus(): void {
  remembered.clear();
  changes++;
}

/**
 * The status for the AI button: can the way you chose reach the AI (for Claude Code: is it
 * installed, and are you signed in or is a key saved)? It never asks the AI anything, and
 * remembers its answer for 60 s.
 */
export async function quietStatus(provider: Provider | null): Promise<ProviderStatus> {
  return provider ? statusOf(provider.kind) : { state: "not-chosen" };
}

/** A keychain that can't be read, at the tick that reads it. */
function keychainProblem(kind: ProviderKind): KnownStatus {
  return { state: "problem", kind, check: problem(adapterFor(kind).checks[1] ?? "signed-in", "keychain") };
}

function statusOf(kind: ProviderKind): Promise<KnownStatus> {
  const kept = remembered.get(kind);
  if (kept && kept.locale === locale() && Date.now() - kept.at < REMEMBER_MS) return kept.status;
  const adapter = adapterFor(kind);
  // A keychain that can't be read is the problem, never "no key saved", which would quietly use the program's own sign-in.
  const status = adapter.status().catch((error: unknown): KnownStatus => {
    if (error instanceof KeychainError) return keychainProblem(kind);
    throw error;
  });
  remembered.set(kind, { at: Date.now(), locale: locale(), status });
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
  const [status, saved] = await Promise.all([statusOf(kind), secret ? readSecret(secret).then(Boolean, () => null) : false]);
  // A keychain that can't be read is a keychain problem, never "no key saved".
  if (saved === null) return { kind, status: keychainProblem(kind), takesKey: true, keySaved: false };
  return { kind, status, takesKey: !!secret, keySaved: saved };
}
