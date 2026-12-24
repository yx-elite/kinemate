"use client";

import { cn } from "cn";
import { Lock } from "lucide-react";
import { type HTMLMotionProps, motion as animated, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { usePanel } from "./panel";

/** How the card comes and goes while it floats: it slides a little and fades, as the panels glide. */
const SLIDE = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };
/** On a side the panel itself stays, so only what is in it changes, quick and soft. */
const FADE = { duration: 0.16, ease: "easeOut" as const };

/** Why what the card shows can't be changed here, over its fields. */
export function ReadOnlyWhy({ children }: { children?: ReactNode }) {
  return (
    children && (
      <p className="-mb-1 flex gap-1.5 leading-4 text-muted-foreground">
        <Lock aria-hidden size={12} className="mt-0.5 shrink-0" />
        {children}
      </p>
    )
  );
}

/**
 * What the details panel holds: the chosen step, a shot of the tour, the selected part or the move you make. On a side it
 * fills its place there and only fades in. While it floats it is a card, 300 px wide, that slides in
 * from the right and out again inside `AnimatePresence`. Its title row is a `PanelHead`.
 */
export function DetailsCard({ className, ...props }: HTMLMotionProps<"section">) {
  const docked = usePanel().side !== null;
  const still = useReducedMotion();
  const away = { opacity: 0, x: still || docked ? 0 : 16 };
  return (
    <animated.section
      initial={away}
      animate={{ opacity: 1, x: 0 }}
      exit={away}
      transition={still ? { duration: 0 } : docked ? FADE : SLIDE}
      className={cn("pointer-events-auto flex min-h-0 flex-col text-(length:--fs-row)", docked ? "size-full" : "menu max-h-full w-75 max-w-full overflow-hidden p-0", className)}
      {...props}
    />
  );
}
