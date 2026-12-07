import { cn } from "cn";

/** A small grey tag for something that comes later, such as "Soon" or "M2–3". */
export function SoonTag({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cn("shrink-0 rounded-md border px-1.5 font-mono text-[10.5px] leading-[18px] text-muted-foreground", className)}>
      {children}
    </span>
  );
}
