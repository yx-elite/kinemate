"use client";

import { Lock } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/** How the card comes and goes: it slides a little and fades, as the panels glide. */
const CARD_GLIDE = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

/**
 * The card of what you chose on the timeline, a step or a shot, on the stage's right. It slides in
 * when one is chosen and out when none is (inside `AnimatePresence`); from one to the next it stays and
 * only what it says changes.
 */
export function SideCard({ label, children }: { label: string; children: ReactNode }) {
  const still = useReducedMotion();
  const away = { opacity: 0, x: still ? 0 : 16 };
  return (
    <motion.section
      aria-label={label}
      initial={away}
      animate={{ opacity: 1, x: 0 }}
      exit={away}
      transition={still ? { duration: 0 } : CARD_GLIDE}
      className="menu pointer-events-auto flex max-h-full w-80 flex-col overflow-hidden p-0 text-[13px]"
    >
      {children}
    </motion.section>
  );
}

/** Why the card can't be changed here, under its title. */
export function ReadOnlyWhy({ children }: { children?: ReactNode }) {
  return (
    children && (
      <p className="flex items-center gap-2 px-3 pb-2 text-xs text-muted-foreground">
        <Lock aria-hidden size={13} className="shrink-0" />
        {children}
      </p>
    )
  );
}

/** The buttons at the foot of the card, which stay while it scrolls. */
export function CardFoot({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 gap-1.5 border-t p-1.5">{children}</div>;
}
