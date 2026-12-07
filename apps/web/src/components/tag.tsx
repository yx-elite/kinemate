import { cn } from "cn";

/** A small chip for a short label or count, such as "Soon", "M2–3" or "3 modules". */
export function Tag({ children, tone = "default", className }: { children: string; tone?: "default" | "accent"; className?: string }) {
  return <span className={cn(tone === "accent" ? "tag-accent" : "tag", className)}>{children}</span>;
}
