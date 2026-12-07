import os from "node:os";
import type { Person } from "@kinemate/schema";

/**
 * You: the user name and the computer name. Saved with new workspaces and modules, and in every lock.
 * Tests set KINEMATE_USER and KINEMATE_COMPUTER, so one computer can act as several people.
 */
export function currentPerson(): Person {
  return { user: process.env.KINEMATE_USER || os.userInfo().username, computer: process.env.KINEMATE_COMPUTER || os.hostname() };
}
