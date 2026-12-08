"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "cn";

/** Fast at first, then settling softly: how things open, close and swap in Kinemate. */
export const FLUID = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const;

/** Opens and closes its content smoothly: the height grows or shrinks while it fades. */
export function Reveal({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={FLUID}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Swaps one thing for another in the same place, such as an icon or a short line of text. The
 * old one fades and shrinks a little while the new one grows in. A new `id` starts a swap. A
 * bigger block, such as a few buttons, shrinks less: pass a `scale` near 1.
 */
export function Swap({ id, children, className, scale = 0.8 }: { id: string; children: ReactNode; className?: string; scale?: number }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      <motion.span
        key={id}
        initial={{ opacity: 0, scale, filter: "blur(2px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale, filter: "blur(2px)" }}
        transition={FLUID}
        className={cn("inline-flex", className)}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}
