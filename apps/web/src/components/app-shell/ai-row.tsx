"use client";

import type { SeenLimit, UsageTotal } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import { ProviderIcon } from "@/components/icons/provider";
import { SparklesIcon } from "@/components/icons/sparkles";
import { AiStatusMenu, chosenKind, statusDot, statusLine, useProviderStatus } from "@/components/provider/ai-status";
import { kindName } from "@/components/provider/providers";
import { FLUID } from "@/components/reveal";
import { PopoverTrigger } from "@/components/ui/popover";
import { PlanLimits, shownName, usedNow } from "@/components/settings/plan-limits";
import { useUsage } from "@/components/settings/use-usage";
import { DOTS } from "@/components/status-dot";
import { usePhone } from "@/hooks/use-phone";
import { totalUsdText } from "@/lib/run-text";
import { useFold } from "./app-shell";
import { SideTip } from "./sidebar";

/**
 * The AI at the foot of the sidebar, with a small status dot: the mark of the AI you chose, in one colour like the icons
 * above it, and sparkles while none is set up. A click opens the AI menu. While the sidebar is open it also says who pays
 * and how much is used: on a plan its name and the general limit you are nearest to, with an API key what today cost. Point
 * at it then and the rest rises from behind it: every limit, or what this month cost. The limits come from the AI's program,
 * or from the newest run when it can't answer. It never asks the AI anything.
 */
export function AiRow() {
  const { status } = useProviderStatus();
  const { summary, provider, planLimit: onPlan, plan, withKey = true } = useUsage();
  const { folded } = useFold();
  const phone = usePhone();
  const { ref, hover } = useIconHover();
  const { open, opens } = useOpensOnHover();
  const chosen = chosenKind(status);
  const dot = statusDot(status);
  const label = t("shell.ai.label", { status: statusLine(status) });
  const known = summary && provider ? { summary, program: kindName(provider) } : null;
  const limits = plan?.limits.length ? plan.limits : (summary?.limits ?? []);
  const near = known && onPlan ? nearest(limits) : undefined;
  return (
    <section aria-label={known ? t("shell.ai.usage") : undefined} className="relative" {...opens}>
      {known && (
        <Sheet shown={open && !folded && !phone && (!onPlan || limits.length > 0)}>
          <p className="mb-3 truncate text-xs text-muted-foreground">{onPlan ? (plan?.email ?? known.program) : t("shell.ai.payAsYouGo")}</p>
          {onPlan ? (
            <PlanLimits limits={limits} small grow />
          ) : (
            <dl className="flex flex-col gap-1.5 text-xs">
              <Spent label={t("shell.ai.today")} total={known.summary.today} />
              <Spent label={t("shell.ai.month")} total={known.summary.month} />
            </dl>
          )}
        </Sheet>
      )}
      <AiStatusMenu
        side={phone ? "bottom" : "right"}
        align="end"
        trigger={
          <SideTip label={label}>
            <PopoverTrigger render={<button type="button" aria-label={label} className="side-row" {...hover} />}>
              <span className="relative grid size-9 place-items-center">
                {chosen ? <ProviderIcon ref={ref} kind={chosen} size={17} mono /> : <SparklesIcon ref={ref} size={17} />}
                {(dot === "ok" || dot === "bad") && <span aria-hidden className={cn("absolute top-[7px] right-[7px] box-content size-[7px] rounded-full border-2 border-app", DOTS[dot])} />}
              </span>
              <span className="side-words">
                <span className="min-w-0 flex-1 truncate">{!known ? (chosen ? kindName(chosen) : t("provider.line.setUp")) : onPlan ? (plan?.plan ?? t("shell.ai.plan", { program: known.program })) : withKey ? t("provider.apiKey") : known.program}</span>
                {known && <span className={cn("shrink-0 text-xs text-muted-foreground tabular-nums", near && near.used >= 80 && "text-bad")}>{near ? t("shell.ai.used", { limit: near.name, used: near.used }) : onPlan ? "" : t("shell.ai.spentToday", { usd: totalUsdText(known.summary.today) })}</span>}
              </span>
            </PopoverTrigger>
          </SideTip>
        }
      />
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
          <motion.div initial={away} animate={{ y: 0, opacity: 1 }} exit={away} transition={{ ...FLUID, duration: 0.36 }} className="pointer-events-auto border-t border-border/60 bg-app px-2.5 pt-3.5 pb-2">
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
