import { KeychainError } from "@kinemate/ai";
import { KinemateError } from "@kinemate/workspace";

/** Runs work that asks the keychain, and says a refusal in words a screen shows. */
export async function inKeychain<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof KeychainError ? new KinemateError("KEYCHAIN", error.said) : error;
  }
}
