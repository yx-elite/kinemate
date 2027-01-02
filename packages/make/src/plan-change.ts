import type { MakePlan, MakePlanChange } from "@kinemate/schema";

type Entry = { id?: string; name?: string; kind?: string; axis?: string };
/** What an entry of a list is known by. The rounded corners and broken edges of a part have no name, so their kind and axis say it. */
export const keyOf = (entry: unknown) => {
  const { id, name, kind, axis } = entry as Entry;
  return id ?? name ?? `${kind} ${axis}`;
};

/** `was` with `now` put in: a known entry takes the old one's place by `join`, and a new one goes at the end. */
export function joined(was: readonly unknown[], now: readonly unknown[], join = (_old: unknown, fresh: unknown) => fresh): unknown[] {
  const fresh = new Map(now.map((entry) => [keyOf(entry), entry]));
  const kept = was.map((entry) => {
    const found = fresh.get(keyOf(entry));
    fresh.delete(keyOf(entry));
    return found === undefined ? entry : join(entry, found);
  });
  return [...kept, ...fresh.values()];
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A part with only what is new: its ports and features go in beside those it has. */
function partWith(was: unknown, now: unknown): unknown {
  const [old, next] = [was as Record<string, unknown>, now as Record<string, unknown>];
  const beside = Object.fromEntries(["ports", "features"].flatMap((key) => (Array.isArray(next[key]) ? [[key, joined(listOf(old[key]), next[key])]] : [])));
  return { ...old, ...next, ...beside };
}

/** A plan with the lists that only `change` has, empty: a plan need not have any screws or groups. */
const withLists = (plan: MakePlan, change: object): MakePlan => ({ ...Object.fromEntries(["screws", "groups", "choices"].filter((key) => key in change).map((key) => [key, []])), ...plan });

/** `plan` with a step or a change put in: an entry with a known id or name takes the old one's place, and a new one goes at the end. */
export function changePlan(plan: MakePlan, { remove = [], ...change }: MakePlanChange): MakePlan {
  const gone = new Set(remove);
  const next = Object.fromEntries(
    Object.entries(withLists(plan, change)).map(([key, was]) => {
      const now = change[key as keyof typeof change] as unknown;
      if (!Array.isArray(was) || (now !== undefined && !Array.isArray(now))) return [key, now ?? was];
      if (key === "notes" || was.some((one) => typeof one === "string")) return [key, now ?? was];
      const kept = was.filter((entry) => !gone.has(keyOf(entry)));
      return [key, joined(key === "parts" ? kept.map((part) => without(part, gone)) : kept, listOf(now), key === "parts" ? partWith : undefined)];
    }),
  );
  return next as MakePlan;
}

/** A part without the ports and features that `gone` names, such as "base.threads". */
function without(part: unknown, gone: ReadonlySet<string>): unknown {
  const old = part as Record<string, unknown> & { id: string };
  const left = Object.fromEntries(["ports", "features"].flatMap((key) => (Array.isArray(old[key]) ? [[key, old[key].filter((entry) => !gone.has(`${old.id}.${keyOf(entry)}`))]] : [])));
  return { ...old, ...left };
}

/** Only what makes `now` another plan than `was`, each changed entry whole. Small, so every step of a plan can be kept. */
export function stepOf(was: MakePlan, now: MakePlan): PlanStepKept {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const gone: string[] = [];
  const change = Object.entries(now).flatMap(([key, next]) => {
    const old = was[key as keyof MakePlan] as unknown;
    if (same(old, next)) return [];
    if (!Array.isArray(next) || key === "notes") return [[key, next]];
    const known = new Map(listOf(old).map((entry) => [keyOf(entry), entry]));
    const left = new Set(next.map(keyOf));
    gone.push(...[...known.keys()].filter((id) => !left.has(id)).map((id) => `${key}.${id}`));
    return [[key, next.filter((entry) => !same(known.get(keyOf(entry)), entry))]];
  });
  return { ...Object.fromEntries(change), ...(gone.length > 0 && { gone }) };
}

/** `was` after that step. */
export function withStep(was: MakePlan, step: PlanStepKept): MakePlan {
  const gone = new Set(step.gone as string[] | undefined);
  return Object.fromEntries(
    Object.entries(withLists(was, step)).map(([key, old]) => {
      const now = step[key];
      if (!Array.isArray(old) || key === "notes") return [key, now ?? old];
      return [key, joined(old.filter((entry) => !gone.has(`${key}.${keyOf(entry)}`)), listOf(now))];
    }),
  ) as MakePlan;
}
type PlanStepKept = Record<string, unknown>;

/** A plan nobody has said anything of yet: the first step fills it. */
export const NO_PLAN = { name: "", purpose: "", sizes: [], derived: [], parts: [], joints: [], cycle: [], sums: [], bends: [], chains: [], tolerances: "ISO 2768-mK", notes: [] } as MakePlan;
