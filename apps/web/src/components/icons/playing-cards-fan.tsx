"use client";

import type { Transition, Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import type { HTMLAttributes } from "react";
import { forwardRef, useCallback, useId, useImperativeHandle, useRef } from "react";

import { cn } from "cn";

// Ours, as lucide-animated has none. At rest it is Lucide's playing-cards-fan, line for line.

export interface PlayingCardsFanIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

interface PlayingCardsFanIconProps extends HTMLAttributes<HTMLDivElement> {
  size?: number;
}

/** Lucide's three lines. It leaves out what another card lies over. */
const FRONT = "M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z";
const MIDDLE = "M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805";
const BACK = "m8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47";
/** The rest of the two cards behind, which shows only while they move. */
const MIDDLE_REST = "M18 7.777V14a2 2 0 0 1-2 2h-6a2 2 0 0 1-.863-.195";
const BACK_REST = "m8 4.389 1.535-.285a2 2 0 0 1 2.332 1.602l1.822 9.833a2 2 0 0 1-1.602 2.331l-3.358.623";

/** The cards close onto the middle one, then fan open. Each turns round the one point that brings it exactly there. */
const CLOSE_AND_OPEN: Transition = { duration: 0.7, times: [0, 0.3, 1], ease: ["easeInOut", [0.22, 1, 0.36, 1]] };
const turns = (closed: number): Variants => ({
  normal: { rotate: 0, transition: { duration: 0.25, ease: "easeOut" } },
  animate: { rotate: [null, closed, 0], transition: CLOSE_AND_OPEN },
});
const FRONT_TURNS = turns(-23.309);
const BACK_TURNS = turns(10.502);
const FRONT_PIVOT = { transformBox: "view-box", transformOrigin: "1.479px 17.099px" } as const;
const BACK_PIVOT = { transformBox: "view-box", transformOrigin: "24.216px 38.221px" } as const;
const ALL = { x: -4, y: -4, width: 32, height: 32 };

const PlayingCardsFanIcon = forwardRef<PlayingCardsFanIconHandle, PlayingCardsFanIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size = 28, ...props }, ref) => {
    const controls = useAnimation();
    const isControlledRef = useRef(false);
    const id = useId();

    useImperativeHandle(ref, () => {
      isControlledRef.current = true;

      return {
        startAnimation: () => controls.start("animate"),
        stopAnimation: () => controls.start("normal"),
      };
    });

    const handleMouseEnter = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (isControlledRef.current) {
          onMouseEnter?.(e);
        } else {
          controls.start("animate");
        }
      },
      [controls, onMouseEnter]
    );

    const handleMouseLeave = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        if (isControlledRef.current) {
          onMouseLeave?.(e);
        } else {
          controls.start("normal");
        }
      },
      [controls, onMouseLeave]
    );

    /** The front card as a hole, so what is behind it doesn't show through. */
    const frontHole = <motion.path animate={controls} d={FRONT} fill="black" stroke="none" style={FRONT_PIVOT} variants={FRONT_TURNS} />;
    return (
      <div
        className={cn(className)}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        {...props}
      >
        <svg
          fill="none"
          height={size}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width={size}
          xmlns="http://www.w3.org/2000/svg"
        >
          <mask id={`${id}-middle`} maskUnits="userSpaceOnUse" {...ALL}>
            <rect {...ALL} fill="white" stroke="none" />
            {frontHole}
          </mask>
          <mask id={`${id}-back`} maskUnits="userSpaceOnUse" {...ALL}>
            <rect {...ALL} fill="white" stroke="none" />
            <rect fill="black" height="14" rx="2" stroke="none" width="10" x="8" y="2" />
            {frontHole}
          </mask>
          <g mask={`url(#${id}-back)`}>
            <motion.g animate={controls} style={BACK_PIVOT} variants={BACK_TURNS}>
              <path d={BACK} />
              <path d={BACK_REST} />
            </motion.g>
          </g>
          <g mask={`url(#${id}-middle)`}>
            <path d={MIDDLE} />
            <path d={MIDDLE_REST} />
          </g>
          <motion.path animate={controls} d={FRONT} style={FRONT_PIVOT} variants={FRONT_TURNS} />
        </svg>
      </div>
    );
  }
);

PlayingCardsFanIcon.displayName = "PlayingCardsFanIcon";

export { PlayingCardsFanIcon };
