import type { Provider, ProviderKind, ProviderStatus } from "@kinemate/schema";
import { adapterFor } from "./registry.ts";

const REMEMBER_MS = 60_000;
let remembered: { kind: ProviderKind; at: number; status: ProviderStatus } | undefined;

/** Called after every tick, so the next quiet status shows what the tick found. */
export function forgetQuietStatus(): void {
  remembered = undefined;
}

/**
 * The status for the AI button: can the way you chose reach the AI (for Claude Code: is it
 * installed, and are you signed in or is a key saved)? It never asks the AI anything, and
 * remembers its answer for 60 s.
 */
export async function quietStatus(provider: Provider | null): Promise<ProviderStatus> {
  if (!provider) return { state: "not-chosen" };
  if (remembered?.kind === provider.kind && Date.now() - remembered.at < REMEMBER_MS) return remembered.status;
  const status = await adapterFor(provider.kind).status();
  remembered = { kind: provider.kind, at: Date.now(), status };
  return status;
}
