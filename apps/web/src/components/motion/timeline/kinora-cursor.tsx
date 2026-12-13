"use client";

import { cn } from "cn";
import { motion } from "motion/react";
import { AGENT } from "@/lib/agent";

/** How long the cursor takes to glide to the next bar. */
export const CURSOR_GLIDE_S = 0.35;

/** Whether Kinora's cursor acts now: the page is marked meanwhile, so Escape skips it before it shuts the chat. */
export const kinoraActing = () => document.documentElement.dataset.kinoraActs !== undefined;

/** Marks the page while Kinora's cursor acts, or takes the mark away. */
export function setKinoraActing(on: boolean) {
  if (on) document.documentElement.dataset.kinoraActs = "";
  else delete document.documentElement.dataset.kinoraActs;
}

/**
 * Kinora's cursor on the timeline: a lime pointer on carbon with its name, as it acts out a change
 * Kinora makes. It glides to a bar, then holds it and follows each frame while it drags. It never
 * takes the pointer, and it moves by transform only. Not drawn when the computer asks for less motion.
 */
export function KinoraCursor({ x, y, held, flip = false }: { x: number; y: number; held: boolean; flip?: boolean }) {
  return (
    <motion.div
      aria-hidden
      data-kinora-cursor=""
      className={cn("pointer-events-none absolute top-0 left-0 z-[5] flex items-start gap-0.5", flip && "flex-row-reverse")}
      initial={{ x, y, opacity: 0, scale: 0.8 }}
      animate={{ x, y, opacity: 1, scale: held ? 0.9 : 1 }}
      exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
      // While it holds a bar it follows each frame; between bars it glides.
      transition={{ x: held ? { duration: 0 } : { duration: CURSOR_GLIDE_S, ease: [0.22, 1, 0.36, 1] }, y: held ? { duration: 0 } : { duration: CURSOR_GLIDE_S, ease: [0.22, 1, 0.36, 1] }, default: { duration: 0.15 } }}
    >
      <svg width="16" height="18" viewBox="0 0 16 18" className="-mt-px -ml-px shrink-0 overflow-visible">
        <path d="M1.5 1.5 L14 9.2 L8.2 10.4 L5.2 16 Z" strokeWidth={1.5} strokeLinejoin="round" className="fill-lime stroke-carbon" />
      </svg>
      <span className={cn("cursor-tag mt-3", flip && "-mr-1")}>{AGENT}</span>
    </motion.div>
  );
}
