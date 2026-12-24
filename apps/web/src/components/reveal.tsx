"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";
import { EASE_FLUID } from "@/lib/glide";

/** Fast at first, then settling softly: how things open, close and swap in Kinemate. */
export const FLUID = { duration: 0.3, ease: EASE_FLUID } as const;

const WELCOME_HANDOFF = "kinemate:welcome-handoff";

/** Marks that the user is finishing onboarding so the main shell can play its one-time arrival transition. */
export function markWelcomeHandoff() {
  try {
    sessionStorage.setItem(WELCOME_HANDOFF, "1");
  } catch {
    // Private browsing or blocked storage simply skips the arrival transition.
  }
}

/** Reads and clears the one-time onboarding handoff flag. */
export function consumeWelcomeHandoff(): boolean {
  try {
    if (sessionStorage.getItem(WELCOME_HANDOFF) !== "1") return false;
    sessionStorage.removeItem(WELCOME_HANDOFF);
    return true;
  } catch {
    return false;
  }
}

/** Opens and closes its content smoothly: the height grows or shrinks while it fades. With less motion asked for, it opens and closes at once. */
export function Reveal({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={reduce ? { duration: 0 } : FLUID}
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

/**
 * Eases a box's height from what it was to what it is whenever `id` changes, so new content of
 * another size never makes it jump. Put the returned ref on the box. The box does not clip.
 */
function useEasedHeight<T extends HTMLElement>(id: string) {
  const [box, animate] = useAnimate<T>();
  const reduce = useReducedMotion();
  const height = useRef(0);
  const shown = useRef(id);

  // The height as drawn, so a change can start from it. It also follows content that grows by itself.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => (height.current = entry.borderBoxSize[0].blockSize));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [box]);

  // Runs before the new content is drawn: hold the old height, then ease to the new one.
  useLayoutEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    const element = box.current;
    const to = element.offsetHeight;
    // Hold the old height at once: the animation's first frame comes a frame later, and the new height would flash.
    element.style.setProperty("height", `${height.current}px`);
    void animate(element, { height: [height.current, to] }, reduce ? { duration: 0 } : FLUID).then(() => {
      element.style.height = "";
    });
  }, [id, box, animate, reduce]);

  return box;
}

/**
 * How a block turns to other content: the old one fades quickly, rising a little, and only then does
 * the new one come up from below, so the two never stand on top of each other. The old one leaves
 * slow then fast, and the new one comes fast then settles, so the box is never empty for long.
 */
const TURN = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ...FLUID, duration: 0.26 } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] as const } },
};

/** The same turn with less motion: the old content fades, then the new one fades in, in place. */
const TURN_STILL = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: TURN.animate.transition },
  exit: { opacity: 0, transition: TURN.exit.transition },
};

/**
 * Turns a block, such as a card's rows, to the content of another thing, such as another AI. A new
 * `id` starts a turn: the old content fades up and away, the new rises in, and the box eases to its
 * new height only once the new content is in. Content that changes under the same `id`, such as
 * numbers read again, just changes. Keep showing the old content until the new is ready, so a turn
 * never shows an empty box. With less motion asked for, the content only fades. That only changes the
 * turn itself: what turns inside, such as a spinner, moves as it always does. `className` goes on the
 * turning block. The box does not clip, so put it inside something that does.
 */
export function Turn({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  // The content drawn now. The old one stays until it has faded, so the height eases after it, not when `id` changes.
  const [drawn, setDrawn] = useState(id);
  const box = useEasedHeight<HTMLDivElement>(drawn);
  const reduce = useReducedMotion();
  // Called once the block of a new `id` is in the page.
  const landed = useCallback((block: HTMLDivElement | null) => void (block && setDrawn(id)), [id]);
  return (
    <div ref={box}>
      <AnimatePresence initial={false} mode="wait">
        <motion.div key={id} ref={landed} {...(reduce ? TURN_STILL : TURN)} className={className}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const SLIDE = {
  enter: (direction: number) => ({ x: direction * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction * -48, opacity: 0 }),
};

/**
 * Moves from one step to the next in the same place: the old step slides out sideways and fades
 * while the new one slides in, and the box grows or shrinks to fit. `direction` 1 goes forward
 * (the old step leaves to the left), -1 goes back. A new `id` starts a slide. The box does not
 * clip, so put it inside something that does.
 */
export function Slide({ id, direction, children }: { id: string; direction: 1 | -1; children: ReactNode }) {
  const box = useEasedHeight<HTMLDivElement>(id);
  return (
    <div ref={box} className="relative">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <motion.div key={id} custom={direction} variants={SLIDE} initial="enter" animate="center" exit="exit" transition={FLUID}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
