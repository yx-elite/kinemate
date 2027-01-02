import type { ReactNode } from "react";
import { cn } from "cn";

/** The fill for each dot state. The sidebar's AI row and the AI menu reuse it for their own dots. */
export const DOTS = {
  ok: "bg-ok-dot",
  busy: "bg-busy-dot",
  bad: "bg-bad-dot",
  // Hollow: nothing there yet, such as a module with no STEP file.
  empty: "border-[1.5px] border-muted-foreground",
} as const;

export type DotState = keyof typeof DOTS;

/** A small coloured dot with a short label. Status colours only ever appear on dots and short text like this. `wraps`: a whole sentence, such as what went wrong and what to do, shows all of it on more lines. */
export function StatusDot({ state, children, className, wraps = false }: { state: DotState; children: ReactNode; className?: string; wraps?: boolean }) {
  return (
    <span className={cn("inline-flex min-w-0 gap-[7px]", wraps ? "items-start" : "items-center whitespace-nowrap", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", wraps && "mt-[calc((1lh-0.5rem)/2)]", DOTS[state])} />
      {children && <span className={wraps ? "text-pretty" : "truncate"}>{children}</span>}
    </span>
  );
}

/**
 * A dot alone with a soft ring that spreads out from it and fades, slowly, so it reads as something that waits
 * for you, such as a module with changes no version keeps. Smaller than other dots, unless `className` says its size. Still for reduced motion.
 */
export function PulseDot({ state, className }: { state: DotState; className?: string }) {
  return (
    <span aria-hidden className={cn("relative flex size-1.5 shrink-0", className)}>
      <span className={cn("absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping motion-safe:[animation-duration:2s]", DOTS[state])} />
      <span className={cn("relative size-full rounded-full", DOTS[state])} />
    </span>
  );
}
