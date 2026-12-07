import os from "node:os";
import type { Person } from "@kinemate/schema";

/** You: the user name and the computer name. Saved with new workspaces and modules. */
export function currentPerson(): Person {
  return { user: os.userInfo().username, computer: os.hostname() };
}
