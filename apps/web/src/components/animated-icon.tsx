"use client";

import { useReducedMotion } from "motion/react";
import { type FocusEvent, type MouseEvent, useRef } from "react";
import type { IconHandle } from "./still-icon";

type HoverHandlers<M, F> = {
  onMouseEnter?: (event: M) => void;
  onMouseLeave?: (event: M) => void;
  onFocus?: (event: F) => void;
  onBlur?: (event: F) => void;
};

/**
 * Plays the icon when the pointer or keyboard reaches the whole row, not only the icon.
 * Spread `hover` on the row and pass `ref` to the icon. Pass the row's own handlers in `own`,
 * such as those a dialog trigger adds, so they still run.
 */
export function useIconHover<M = MouseEvent<HTMLElement>, F = FocusEvent<HTMLElement>>(own: HoverHandlers<M, F> = {}) {
  const ref = useRef<IconHandle>(null);
  const reduceMotion = useReducedMotion();
  const start = () => {
    if (!reduceMotion) ref.current?.startAnimation();
  };
  const stop = () => ref.current?.stopAnimation();
  const hover: Required<HoverHandlers<M, F>> = {
    onMouseEnter: (event) => {
      start();
      own.onMouseEnter?.(event);
    },
    onMouseLeave: (event) => {
      stop();
      own.onMouseLeave?.(event);
    },
    onFocus: (event) => {
      start();
      own.onFocus?.(event);
    },
    onBlur: (event) => {
      stop();
      own.onBlur?.(event);
    },
  };
  return { ref, hover };
}
