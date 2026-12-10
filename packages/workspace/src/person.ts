import os from "node:os";
import type { Person, Profile } from "@kinemate/schema";
import { loadSettings } from "./settings-store.ts";

/**
 * You: the user name and the computer name, which alone decide whether a lock is yours.
 * Tests set KINEMATE_USER and KINEMATE_COMPUTER, so one computer can act as several people.
 */
export function currentPerson(): Person {
  return { user: process.env.KINEMATE_USER || os.userInfo().username, computer: process.env.KINEMATE_COMPUTER || os.hostname() };
}

/**
 * You, with the name and picture from your settings, as every file that names you saves you. Read
 * each time, so a changed profile shows from the next lock or file. A settings file that can't be
 * read leaves the profile out, so it never stops you building.
 */
export async function currentPersonWithProfile(): Promise<Person> {
  return { ...currentPerson(), ...(await currentProfile()) };
}

/** Your saved name and picture, or none when the settings file can't be read. */
export async function currentProfile(): Promise<Profile | undefined> {
  return (await loadSettings().catch(() => undefined))?.profile;
}

/** The same person at the same computer. Kinemate tells people apart by both, never by the name alone. */
export const isSamePerson = (a: Person, b: Person): boolean => a.user === b.user && a.computer === b.computer;
