import { cn } from "cn";

/** A small grey chip for a short label, such as "Soon", "M2–3" or "Workspace". */
export function Tag({ children, className }: { children: string; className?: string }) {
  return <span className={cn("tag", className)}>{children}</span>;
}
