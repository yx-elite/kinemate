"use client";

import type { MotionStep } from "@kinemate/schema";
import { cn } from "cn";
import { Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** How much of a row is approved: none of its steps, some, or all. */
export type Approved = "none" | "some" | "all";

/** How many of `steps` the engineer approved. A row with no steps has nothing to approve. */
export const approvedOf = (steps: readonly MotionStep[]): Approved => {
  const count = steps.filter((step) => step.approved).length;
  return count === 0 ? "none" : count === steps.length ? "all" : "some";
};

/** The check draws itself in, short and quick, as a stroke would. */
const DRAW = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

/**
 * The mark of an approval: a lime check that draws itself in on a carbon dot, or a lime dash when
 * only some steps of a row are approved. Lime sits on carbon only, and means the engineer's own
 * choice. When the approval goes, the stroke draws itself out and the quiet grey check comes back.
 * Nothing moves with less motion, and nothing plays when the timeline first shows.
 */
export function ApprovedMark({ state, className }: { state: Approved; className?: string }) {
  const still = useReducedMotion();
  const timing = still ? { duration: 0 } : DRAW;
  return (
    <span aria-hidden data-approved={state} className={cn("relative grid size-5 shrink-0 place-items-center", className)}>
      <AnimatePresence initial={false}>
        {state !== "none" && (
          <motion.span key="dot" className="absolute inset-0 rounded-full bg-carbon" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={timing} />
        )}
      </AnimatePresence>
      {state === "none" && <Check size={14} className="text-muted-foreground transition-colors group-hover/approve:text-foreground" />}
      <svg viewBox="0 0 20 20" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute inset-0 size-5">
        <AnimatePresence initial={false}>
          {state === "all" && <motion.path key="all" d="M6 10.4l2.7 2.7L14.2 7.4" className="stroke-lime" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ pathLength: 0 }} transition={timing} />}
          {state === "some" && <motion.path key="some" d="M6.5 10h7" className="stroke-lime" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ pathLength: 0 }} transition={timing} />}
        </AnimatePresence>
      </svg>
    </span>
  );
}

/**
 * The check at the right end of a timeline row: approves every step of the row, or takes the
 * approval away again, without asking. A checkbox that is "mixed" while only some are approved.
 */
export function ApproveButton({ name, state, by, disabled, onToggle }: { name: string; state: Approved; by?: string; disabled?: boolean; onToggle: () => void }) {
  const tip = state === "all" ? `Approved${by ? ` by ${by}` : ""}. Click to take it back.` : state === "some" ? "Some steps approved. Click to approve all." : "Approve every step of this row";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="quiet"
            size="icon-sm"
            role="checkbox"
            aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
            aria-label={`Approve ${name}`}
            disabled={disabled}
            className="group/approve -mr-1.5 shrink-0"
            onClick={(event) => {
              // A click on the row's check never chooses a step.
              event.stopPropagation();
              onToggle();
            }}
          />
        }
      >
        <ApprovedMark state={state} />
      </TooltipTrigger>
      <TooltipContent side="top">{tip}</TooltipContent>
    </Tooltip>
  );
}
