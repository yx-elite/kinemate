import type { ReactNode } from "react";
import { cn } from "cn";

/** A short error under a control, read out as an alert. Renders nothing without a message. */
export function ErrorNote({ children, className }: { children?: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn("text-[13px] text-bad", className)}>
      {children}
    </p>
  );
}
