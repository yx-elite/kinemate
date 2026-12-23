"use client";

import { ChevronRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { SeenLimit, UsageTotal } from "@kinemate/schema";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { KeyIcon } from "@/components/icons/key";
import { ProviderIcon } from "@/components/icons/provider";
import { KIND_NAMES } from "@/components/provider/providers";
import { FLUID, Swap } from "@/components/reveal";
import { PlanLimits, shownName, usedNow } from "@/components/settings/plan-limits";
import { useUsage } from "@/components/settings/use-usage";
import { totalUsdText } from "@/lib/run-text";
import { panelRow } from "./panel";

/**
 * One quiet row at the foot of the side panel: who pays for the AI and how much is used. On a plan, such as a Claude
 * plan, its name and the general limit you are nearest to; with an API key, what today cost. Point at it and the rest
 * rises from behind it: every limit, or what this month cost. A click opens Settings › AI. The limits come from the AI's
 * program, or from the newest run when it can't answer. It shows once the AI is set up, and never asks the AI anything.
 */
export function UsageTracker() {
  const { summary, provider, planLimit: onPlan, plan, withKey = true } = useUsage();
  const { ref, hover } = useIconHover();
  const { open, opens } = useOpensOnHover();
  if (!summary || !provider) return null;
  const program = KIND_NAMES[provider];
  const limits = plan?.limits.length ? plan.limits : summary.limits;
  const near = onPlan ? nearest(limits) : undefined;
  const more = !onPlan || limits.length > 0;
  const shown = open && more;
  return (
    <section aria-label="AI usage" className="relative shrink-0 p-2" {...opens}>
      <Sheet shown={shown}>
        <p className="mb-3 truncate text-xs text-muted-foreground">{onPlan ? (plan?.email ?? program) : "Pay as you go"}</p>
        {onPlan ? (
          <PlanLimits limits={limits} small grow />
        ) : (
          <dl className="flex flex-col gap-1.5 text-xs">
            <Spent label="Today" total={summary.today} />
            <Spent label="This month" total={summary.month} />
          </dl>
        )}
      </Sheet>
      <span aria-hidden className={cn("absolute inset-x-0 top-0 h-px bg-border/60 transition-opacity", shown && "opacity-0")} />
      <Link href="/settings/ai" className={panelRow} {...hover}>
        {onPlan || !withKey ? <ProviderIcon ref={ref} kind={provider} size={16} /> : <KeyIcon ref={ref} size={16} />}
        <span className="min-w-0 flex-1 truncate">{onPlan ? (plan?.plan ?? `${program} plan`) : withKey ? "API key" : program}</span>
        <Swap id={shown ? "more" : "short"} scale={0.95} className="shrink-0 items-center text-xs text-muted-foreground tabular-nums">
          {shown ? (
            <>
              AI settings
              <ChevronRight aria-hidden size={14} className="-mr-1" />
            </>
          ) : (
            <span className={cn(near && near.used >= 80 && "text-bad")}>{near ? `${near.name} ${near.used}%` : onPlan ? "" : `Today ${totalUsdText(summary.today)}`}</span>
          )}
        </Swap>
      </Link>
    </section>
  );
}

/** What rises from behind the row, over the end of the panel's list. It slides up whole with its line on top, and back down the same way. */
function Sheet({ shown, children }: { shown: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const away = reduce ? { opacity: 0 } : { y: "100%" };
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-full overflow-hidden">
      <AnimatePresence>
        {shown && (
          <motion.div initial={away} animate={{ y: 0, opacity: 1 }} exit={away} transition={{ ...FLUID, duration: 0.36 }} className="pointer-events-auto border-t border-border/60 bg-panel px-4 pt-3.5 pb-2">
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Open while a mouse rests on it or the keyboard is on it, so a pointer that only passes by opens nothing. Escape closes it. A finger has no resting, so a tap goes straight to the link. */
function useOpensOnHover() {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const soon = (next: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), wait);
  };
  return {
    open,
    opens: {
      onPointerEnter: ({ pointerType }: PointerEvent) => pointerType === "mouse" && soon(true, 90),
      onPointerLeave: () => soon(false, 140),
      onFocus: ({ target }: { target: Element }) => target.matches(":focus-visible") && soon(true, 0),
      onBlur: () => soon(false, 0),
      onKeyDown: ({ key }: { key: string }) => key === "Escape" && soon(false, 0),
    },
  };
}

function Spent({ label, total }: { label: string; total: UsageTotal }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{totalUsdText(total)}</dd>
    </div>
  );
}

/** The general limit with the least left. A limit of one model only says nothing about the others, so it counts only when there is no other. */
function nearest(limits: readonly SeenLimit[]): { name: string; used: number } | undefined {
  const general = limits.filter(({ window }) => !window.includes(":"));
  const [most] = (general.length > 0 ? general : limits).map((limit) => ({ name: shownName(limit), used: usedNow(limit) })).sort((a, b) => b.used - a.used);
  return most;
}
