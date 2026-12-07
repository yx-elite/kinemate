import type { ReactNode } from "react";
import { cn } from "cn";

const DOTS = {
  ok: "bg-ok",
  busy: "bg-busy",
  bad: "bg-bad",
  // Hollow: nothing there yet, such as a module with no STEP file.
  empty: "ring-[1.5px] ring-muted-foreground ring-inset",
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
