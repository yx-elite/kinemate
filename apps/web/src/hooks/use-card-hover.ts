"use client";

import { useState } from "react";
import { useIconHover } from "@/components/animated-icon";

/** The frame of a card you can open: lifts a little more on hover, with a ring when its link has the keyboard. */
const CARD_FRAME =
  "tray card-link group relative flex w-full flex-col has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring";

/**
 * Whether a card is pointed at, and the props of its `motion.article`: it rises 2 px and plays its
 * "Open" arrow while you point at it. `held` keeps that look, such as while the card's menu is open,
 * so the pointer moving onto the menu never makes "Open" slide out and in again.
 */
export function useCardHover(held: boolean) {
  const [pointed, setPointed] = useState(false);
  const { ref: arrowRef, hover } = useIconHover({ onMouseEnter: () => setPointed(true), onMouseLeave: () => setPointed(false) });
  const hovered = pointed || held;
  const props = {
    initial: false,
    animate: { y: hovered ? -2 : 0 },
    transition: { duration: 0.2, ease: "easeOut" },
    onMouseEnter: hover.onMouseEnter,
    onMouseLeave: hover.onMouseLeave,
    className: CARD_FRAME,
  } as const;
  return { hovered, arrowRef, props };
}
