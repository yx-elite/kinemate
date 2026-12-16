import { cn } from "cn";
import type { ReactNode } from "react";

/** A small picture of a shot, or its grey place while the picture is on its way. `children` stand on it, such as its number. */
export function Still({ picture, className, children }: { picture?: string; className?: string; children?: ReactNode }) {
  return (
    <span className={cn("still bg-cover bg-center", className)} style={picture ? { backgroundImage: `url("${picture}")` } : undefined}>
      {children}
    </span>
  );
}
