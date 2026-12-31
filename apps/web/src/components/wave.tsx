import { cn } from "cn";
import type { CSSProperties } from "react";

/** Nine dots in a wave, in the live colour: while what is around it (`data-on`) moves and the cycle plays, and as the sign of a machine Kinora works on. */
export function Wave({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("tl-wave shrink-0", className)}>
      {Array.from({ length: 9 }, (_, at) => (
        <i key={at} style={{ "--n": (at % 3) + Math.floor(at / 3) } as CSSProperties} />
      ))}
    </span>
  );
}
