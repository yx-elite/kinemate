import { moduleNameProblem, nameProblem } from "@kinemate/schema";
import { InvalidNameError } from "./errors.ts";

/** The typed name, trimmed. Throws `InvalidNameError` before anything is made. */
export function checkName(typed: string, problem: (typed: string) => string | null = nameProblem): string {
  const found = problem(typed);
  if (found) throw new InvalidNameError(found);
  return typed.trim();
}

export function checkModuleName(typed: string): string {
  return checkName(typed, moduleNameProblem);
}
