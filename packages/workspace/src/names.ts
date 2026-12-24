import type { Said } from "@kinemate/words";
import { InvalidNameError } from "./errors.ts";

/** The typed name, trimmed. Throws `InvalidNameError` before anything is made. */
export function checkName(typed: string, problem: (typed: string) => Said | null): string {
  const found = problem(typed);
  if (found) throw new InvalidNameError(found);
  return typed.trim();
}
