"use client";

import { BrandMoment, Mark } from "@kinemate/design";
import { motion, useAnimate } from "motion/react";
import { type RefObject, useEffect, useState, useSyncExternalStore } from "react";

/** The mark's size in the big brand moment. It starts at 1.5 times this. */
const INTRO_SIZE = 96;
/** The last letter of the word lands at 52% of the brand moment's 7 s loop (`km-brand-letter` in motion.css). */
const LETTERS_IN = 0.52 * 7000;
/** How long the brand moment plays in the middle before the mark moves to its place: the word, then a short look at it. */
const BRAND_TIME = LETTERS_IN + 300;
const GLIDE = { duration: 0.7, ease: [0.65, 0, 0.35, 1] } as const;
const WORD_OUT = { duration: 0.35, ease: [0.37, 0, 0.63, 1] } as const;

/** Once per page load, set when the opening lands. */
let played = false;
const subscribeNever = () => () => {};
const skips = () => played || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The opening, shown until it lands. Skipped when the computer asks for less motion, and after the first time. */
export function useOpening() {
  // The first HTML always holds the opening. The skip is read once the page wakes up.
  const skipped = useSyncExternalStore(subscribeNever, skips, () => false);
  const [landed, setLanded] = useState(false);
  const land = () => {
    played = true;
    setLanded(true);
  };
  return { shown: skipped || landed, land };
}

/** The mark in the theme's colours. */
export function BrandMark({ size }: { size: number }) {
  return (
    <>
      <Mark theme="light" size={size} decorative className="dark:hidden" />
      <Mark theme="dark" size={size} decorative className="hidden dark:block" />
    </>
  );
}

const centre = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

/**
 * The brand moment, large in the middle of the empty page: the mark draws, then the word comes out
 * beside it (CSS, so it plays before the page wakes up). Then the word fades back toward the mark
 * while the mark glides and shrinks to `slot`. The CSS keeps the mark plain and
 * still from here until well after the glide ends, so the plain mark in the slot takes its place.
 * A click or a key goes on at once.
 */
export function Opening({ slot, onLanded }: { slot: RefObject<HTMLElement | null>; onLanded: () => void }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const [to, setTo] = useState<{ x: number; y: number; scale: number }>();
  useEffect(() => {
    // The theme shows one of the two moments, and less motion shows neither. Its CSS started when
    // the page was drawn, maybe before it woke up.
    const mark = [...scope.current.querySelectorAll(".km-brand-mark")].find((element) => element.getClientRects().length > 0);
    if (!mark) return;
    const go = () => {
      stop();
      // Move and scale the lockup so the mark inside it, not the lockup's middle, lands on the slot.
      const from = centre(scope.current.getBoundingClientRect());
      const box = mark.getBoundingClientRect();
      const target = slot.current!.getBoundingClientRect();
      const scale = target.width / box.width;
      const markAt = centre(box);
      const slotAt = centre(target);
      setTo({ x: slotAt.x - from.x - scale * (markAt.x - from.x), y: slotAt.y - from.y - scale * (markAt.y - from.y), scale });
      animate(".km-brand-word", { opacity: 0, x: -INTRO_SIZE / 4 }, WORD_OUT);
    };
    const timer = setTimeout(go, BRAND_TIME - Number(mark.getAnimations()[0]?.currentTime ?? 0));
    const stop = () => {
      clearTimeout(timer);
      removeEventListener("pointerdown", go);
      removeEventListener("keydown", go);
    };
    addEventListener("pointerdown", go);
    addEventListener("keydown", go);
    return stop;
  }, [animate, scope, slot]);
  return (
    // Flex, not grid: a flex item wider than the screen still sits in the middle, spilling out evenly.
    <div aria-hidden className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center motion-reduce:hidden">
      <motion.div ref={scope} initial={false} animate={to ?? { x: 0, y: 0, scale: 1 }} transition={GLIDE} onAnimationComplete={() => to && onLanded()}>
        {/* Smaller on a phone, so the word fits across the screen. */}
        <div className="max-sm:scale-60">
          <div className="dark:hidden">
            <BrandMoment theme="light" markSize={INTRO_SIZE} bare decorative />
          </div>
          <div className="hidden dark:block">
            <BrandMoment theme="dark" markSize={INTRO_SIZE} bare decorative />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
