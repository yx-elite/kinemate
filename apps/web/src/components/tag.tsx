import type { ReactNode } from "react";
import { cn } from "cn";

const TONES = { default: "tag", accent: "tag-accent", soft: "tag-soft" } as const;

/** A small chip for a short label or count, such as "Soon" or "3 modules". Never for keys: those are `<Keys>`. */
export function Tag({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "accent" | "soft"; className?: string }) {
  return <span className={cn(TONES[tone], className)}>{children}</span>;
}
