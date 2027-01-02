import { reachOf, type Resolved, resolvePlan, resolveSoFar, type Sum, workOutSums } from "@kinemate/make";
import { type Measured, measuredMachine } from "@kinemate/make/concept";
import type { MakePlan } from "@kinemate/schema";
import { type Broken, brokenIn } from "./sizes-live";

// What of a plan takes longer than a picture may: every screw, what the machine reaches and does, and its sums. It runs beside the page.

/** A plan to work out, and the one before, to say what the change broke. */
export type PlanJob = { n: number; plan: MakePlan; whole: boolean; was: MakePlan | null };
export type PlanWorked = { sums: Sum[]; measured: Measured; reach: ReturnType<typeof reachOf> };
/** First how the parts stand and which are wrong, then the rest. `machine` is null when the plan can't stand. */
export type PlanAnswer = { n: number; machine: Resolved | null; broken: Broken[]; worked: PlanWorked | null };

const resolved = (plan: MakePlan, whole: boolean) => (whole ? resolvePlan(plan) : resolveSoFar(plan)).machine;
const say = (answer: PlanAnswer) => postMessage(answer);
/** The plan before, as it was worked out: it is asked for again with each step of a size. */
let before: { text: string; machine: Resolved; sums: Sum[] } | null = null;

addEventListener("message", ({ data }: MessageEvent<PlanJob>) => {
  const { n, plan, whole, was } = data;
  const machine = resolved(plan, whole);
  if (!machine) return say({ n, machine, broken: [], worked: null });
  const text = was && JSON.stringify(was);
  if (was && before?.text !== text) {
    const old = resolved(was, whole);
    before = old && { text: text!, machine: old, sums: workOutSums(was, old).sums };
  }
  const old = was ? before : null;
  const broken = old ? brokenIn(old.machine, machine) : [];
  say({ n, machine, broken, worked: null });
  const { sums } = workOutSums(plan, machine);
  const right = new Set(old?.sums.filter(({ ok }) => ok).map(({ id }) => id));
  const wrong = sums.filter(({ id, ok }) => !ok && right.has(id)).map(({ id, name, must }): Broken => ({ kind: "sum", about: id, a: name, must }));
  say({ n, machine, broken: [...broken, ...wrong], worked: { sums, measured: measuredMachine(machine), reach: reachOf(machine) } });
});
