import type { ReactNode } from "react";
import { cn } from "cn";

/** The fill for each dot state. The AI rail and menu reuse it for their own dots. */
export const DOTS = {
  ok: "bg-ok-dot",
  busy: "bg-busy-dot",
  bad: "bg-bad-dot",
  // Hollow: nothing there yet, such as a module with no STEP file.
  empty: "border-[1.5px] border-muted-foreground",
} as const;

export type DotState = keyof typeof DOTS;

/** A small coloured dot with a short label. Status colours only ever appear on dots and short text like this. */
export function StatusDot({ state, children, className }: { state: DotState; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[7px] whitespace-nowrap", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOTS[state])} />
      {children}
    </span>
  );
}
