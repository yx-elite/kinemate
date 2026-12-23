"use client";

import type { ProviderKind } from "@kinemate/schema";
import { motion, useAnimation } from "motion/react";
import type { HTMLAttributes } from "react";
import { forwardRef, useImperativeHandle } from "react";
import { MarkArt, markColour, markOf } from "@/components/provider-mark";
import type { IconHandle } from "@/components/still-icon";

/**
 * An AI's mark as an animated icon, for a button of its own: it turns a little on hover, as far as its
 * shape likes. It shows in the AI's own colours, as `ProviderMark` does; `mono` draws it in the colour
 * around it instead, for the sidebar, whose icons have no colour.
 */
const ProviderIcon = forwardRef<IconHandle, HTMLAttributes<HTMLDivElement> & { kind: ProviderKind; size?: number; mono?: boolean }>(({ kind, className, size = 16, mono = false, ...props }, ref) => {
  const controls = useAnimation();
  const { turn } = markOf(kind);
  useImperativeHandle(ref, () => ({
    startAnimation: () => controls.start({ rotate: turn, transition: { type: "spring", stiffness: 160, damping: 14 } }),
    stopAnimation: () => controls.start({ rotate: 0, transition: { type: "spring", stiffness: 160, damping: 18 } }),
  }));
  return (
    <div className={className} {...props}>
      <motion.svg animate={controls} width={size} height={size} viewBox="0 0 24 24" className={markColour(mono)} aria-hidden>
        <MarkArt kind={kind} mono={mono} />
      </motion.svg>
    </div>
  );
});

ProviderIcon.displayName = "ProviderIcon";

export { ProviderIcon };
