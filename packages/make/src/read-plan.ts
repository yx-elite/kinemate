import { MakePlan, type MakeProblem } from "@kinemate/schema";
import type { z } from "zod";

/** A plan as Kinora sent it. */
export function readPlan(sent: unknown): { plan: MakePlan } | { plan: null; faults: MakeProblem[] } {
  const { data, faults } = readAs(MakePlan, sent);
  return data ? { plan: data } : { plan: null, faults };
}

/** Data as Kinora sent it. A number or a list she wrote as text is taken as what it is; anything else wrong is told by its place. */
export function readAs<T>(shape: z.ZodType<T>, sent: unknown): { data: T; faults: [] } | { data: null; faults: MakeProblem[] } {
  let read = shape.safeParse(sent);
  if (read.success) return { data: read.data, faults: [] };
  const mended = structuredClone(sent);
  for (const issue of read.error.issues) if (issue.code === "invalid_type") mend(mended, issue.path, issue.expected);
  read = shape.safeParse(mended);
  if (read.success) return { data: read.data, faults: [] };
  return { data: null, faults: read.error.issues.flatMap(nearest).slice(0, 20).map(({ path, message }) => ({ about: placeOf(mended, path), text: message })) };
}

type Issue = Pick<z.core.$ZodIssue, "path" | "message">;

/** What is wrong with an entry that may be one of two kinds, such as a step: the faults of the kind it comes nearest to. */
function nearest(issue: z.core.$ZodIssue): Issue[] {
  const kinds = issue.code === "invalid_union" ? issue.errors.filter((kind) => kind.some(({ path }) => path.length > 0)) : [];
  const [best] = kinds.sort((a, b) => a.length - b.length);
  return best ? best.flatMap(nearest).map(({ path, message }) => ({ path: [...issue.path, ...path], message })) : [issue];
}

function mend(root: unknown, path: readonly PropertyKey[], expected: string) {
  const last = path.at(-1);
  const holder = path.slice(0, -1).reduce<unknown>((at, key) => (at as Record<PropertyKey, unknown> | undefined)?.[key], root) as Record<PropertyKey, unknown> | undefined;
  const value = last !== undefined && holder ? holder[last] : undefined;
  if (typeof value !== "string" || !["number", "int", "array", "object", "record", "tuple", "boolean"].includes(expected)) return;
  try {
    holder![last!] = JSON.parse(value);
  } catch {
    // Not a value written as text: the fault is told.
  }
}

/** "parts[table].ports[2].along": an entry by its id or name, which stays the same when others come and go. */
function placeOf(root: unknown, path: readonly PropertyKey[]): string {
  let at: unknown = root;
  return path.reduce<string>((words, key) => {
    at = (at as Record<PropertyKey, unknown> | undefined)?.[key];
    if (typeof key !== "number") return words ? `${words}.${String(key)}` : String(key);
    const { id, name } = (at ?? {}) as { id?: unknown; name?: unknown };
    return `${words}[${String(id ?? name ?? key)}]`;
  }, "");
}
