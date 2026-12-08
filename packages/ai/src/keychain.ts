import { AsyncEntry } from "@napi-rs/keyring";

/** The keychain entry's name. Tests set `KINEMATE_KEYCHAIN_SERVICE` so they never touch yours. */
function entry(): AsyncEntry {
  return new AsyncEntry(process.env.KINEMATE_KEYCHAIN_SERVICE || "Kinemate", "anthropic-api-key");
}

/** The keychain refused to save, read or delete. This is never "no key saved". */
export class KeychainError extends Error {
  constructor(action: string, cause: unknown) {
    super(`The keychain didn't let Kinemate ${action} your API key.`, { cause });
    this.name = "KeychainError";
  }
}

/** Runs one keychain action, and turns any failure into a KeychainError. */
async function inKeychain<T>(action: string, work: (entry: AsyncEntry) => Promise<T>): Promise<T> {
  try {
    return await work(entry());
  } catch (error) {
    throw new KeychainError(action, error);
  }
}

// The key is kept as UTF-8 bytes. Unlike passwords, reading bytes fails loudly when the
// keychain can't be read, so a locked keychain never looks like "no key saved".
export async function saveApiKey(key: string): Promise<void> {
  await inKeychain("save", (entry) => entry.setSecret(new TextEncoder().encode(key)));
}

/** Your saved key, or null when none is saved. */
export async function readApiKey(): Promise<string | null> {
  const bytes = await inKeychain("read", (entry) => entry.getSecret());
  return bytes ? new TextDecoder().decode(Uint8Array.from(bytes)) : null;
}

/** Removes your saved key. Removing a key that isn't there is fine. */
export async function deleteApiKey(): Promise<void> {
  await inKeychain("delete", (entry) => entry.deleteCredential());
}
