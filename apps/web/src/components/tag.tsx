import type { ReactNode } from "react";
import { cn } from "cn";

/** A small chip for a short label, count or keycap, such as "Soon", "3 modules" or "ESC". */
export function Tag({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "accent"; className?: string }) {
  return <span className={cn(tone === "accent" ? "tag-accent" : "tag", className)}>{children}</span>;
}
