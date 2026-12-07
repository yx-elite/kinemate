"use client";

import { useReducedMotion } from "motion/react";
import { useRef } from "react";
import type { IconHandle } from "./still-icon";

/**
 * Plays the icon when the pointer or keyboard reaches the whole row, not only the icon.
 * Spread `hover` on the row and pass `ref` to the icon.
 */
export function useIconHover() {
  const ref = useRef<IconHandle>(null);
  const reduceMotion = useReducedMotion();
  const start = () => {
    if (!reduceMotion) ref.current?.startAnimation();
  };
  const stop = () => ref.current?.stopAnimation();
  return { ref, hover: { onMouseEnter: start, onMouseLeave: stop, onFocus: start, onBlur: stop } };
}
