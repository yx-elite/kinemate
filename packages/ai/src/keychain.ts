import { type Said, say, told } from "@kinemate/words";
import { AsyncEntry } from "@napi-rs/keyring";

/**
 * The keys Kinemate keeps in the keychain, by entry name. One for each way to the AI that takes a key:
 * Anthropic's for Claude Code, a Gemini key for Gemini CLI and another for Antigravity, and an OpenAI
 * key for Codex. Then the keys of the speech services in Settings › Voice (`openai-api-key` is the
 * speech service's).
 */
export type Secret = "anthropic-api-key" | "gemini-api-key" | "antigravity-api-key" | "codex-api-key" | "openai-api-key" | "speech-service-api-key";

/** A keychain entry. Tests set `KINEMATE_KEYCHAIN_SERVICE` so they never touch yours. */
function entry(name: Secret): AsyncEntry {
  return new AsyncEntry(process.env.KINEMATE_KEYCHAIN_SERVICE || "Kinemate", name);
}

type Action = "save" | "read" | "delete";
const REFUSED: Record<Action, Said> = { save: say("ai.keychain.save"), read: say("ai.keychain.read"), delete: say("ai.keychain.delete") };

/** The keychain refused to save, read or delete. This is never "no key saved". */
export class KeychainError extends Error {
  readonly said: Said;

  constructor(action: Action, cause: unknown) {
    const said = REFUSED[action];
    super(told(said), { cause });
    this.name = "KeychainError";
    this.said = said;
  }
}

/** Runs one keychain action, and turns any failure into a KeychainError. */
async function inKeychain<T>(name: Secret, action: Action, work: (entry: AsyncEntry) => Promise<T>): Promise<T> {
  try {
    return await work(entry(name));
  } catch (error) {
    throw new KeychainError(action, error);
  }
}

// Keys are kept as UTF-8 bytes. Unlike passwords, reading bytes fails loudly when the
// keychain can't be read, so a locked keychain never looks like "no key saved".
export async function saveSecret(name: Secret, key: string): Promise<void> {
  await inKeychain(name, "save", (entry) => entry.setSecret(new TextEncoder().encode(key)));
}

/** The saved key, or null when none is saved. */
export async function readSecret(name: Secret): Promise<string | null> {
  const bytes = await inKeychain(name, "read", (entry) => entry.getSecret());
  return bytes ? new TextDecoder().decode(Uint8Array.from(bytes)) : null;
}

/** Removes a saved key. Removing a key that isn't there is fine. */
export async function deleteSecret(name: Secret): Promise<void> {
  await inKeychain(name, "delete", (entry) => entry.deleteCredential());
}

/** Your Anthropic API key, for the AI. */
export const saveApiKey = (key: string) => saveSecret("anthropic-api-key", key);
export const readApiKey = () => readSecret("anthropic-api-key");
export const deleteApiKey = () => deleteSecret("anthropic-api-key");
