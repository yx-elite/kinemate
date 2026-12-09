"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * A thin bar for work on its way, such as an import or processing. `value` runs from 0 to 1. Left
 * out, the amount isn't known yet, and a short piece slides across to show work goes on. When you
 * ask for less motion, the piece stands still in the middle.
 */
export function ProgressBar({ label, value }: { label: string; value?: number }) {
  const still = useReducedMotion();
  const percent = value === undefined ? undefined : Math.floor(value * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-1 overflow-hidden bg-muted">
      {value === undefined ? (
        // The piece is a third of the bar, so 300% of its own width takes it past the right end.
        <motion.div
          className="absolute inset-y-0 left-0 w-1/3 bg-primary"
          initial={{ x: still ? "100%" : "-100%" }}
          animate={{ x: still ? "100%" : "300%" }}
          transition={still ? { duration: 0 } : { duration: 1.2, ease: "easeInOut", repeat: Infinity }}
        />
      ) : (
        <motion.div className="h-full origin-left bg-primary" initial={{ scaleX: 0 }} animate={{ scaleX: value }} transition={{ duration: 0.2, ease: "linear" }} />
      )}
    </div>
  );
}
