"use client";

import type { MakePlan } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { createDesk, type Desk } from "./desk";
import type { PlanAnswer, PlanJob } from "./plan-worker";

/** What was worked out for a plan, by the plan itself. */
export type Worked = PlanAnswer & Pick<PlanJob, "plan" | "was">;

/**
 * Works a plan out beside the page: how the whole of it stands, what the change from `was` broke, its sums and what it reaches. Until the next answer the last one stays.
 */
export function useWorked(plan: MakePlan | null, whole: boolean, was: MakePlan | null): Worked | null {
  const [worked, setWorked] = useState<Worked | null>(null);
  const desk = useRef<Desk<PlanJob> | null>(null);
  useEffect(() => {
    // eslint-disable-next-line i18next/no-literal-string -- a file, and the bundler finds it only when it is written out here
    const worker = new Worker(new URL("./plan-worker.ts", import.meta.url), { type: "module" });
    desk.current = createDesk<PlanJob, PlanAnswer>(worker, (data, { plan, was }) => {
      // The sums come last. Until then those that were wrong still are, or their lines would come and go while you pull.
      setWorked((old) => ({ ...data, broken: data.worked || old?.was !== was ? data.broken : [...data.broken, ...old!.broken.filter(({ kind }) => kind === "sum")], plan, was }));
      return !data.machine || data.worked !== null;
    });
    return () => desk.current?.end();
  }, []);
  useEffect(() => {
    if (plan) desk.current?.ask({ plan, whole, was: was === plan ? null : was });
  }, [plan, whole, was]);
  return worked;
}
