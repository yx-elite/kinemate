"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "cn";

/** Fast at first, then settling softly: how things open, close and swap in Kinemate. */
export const FLUID = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const;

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
  const [box, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();
  const height = useRef(0);
  const shown = useRef(id);

  // The height as drawn, so a slide can start from it. It also follows a step that grows by itself.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => (height.current = entry.borderBoxSize[0].blockSize));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [box]);

  // Runs before the new step is drawn: hold the old height, then ease to the new one.
  useLayoutEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    const element = box.current;
    const to = element.offsetHeight;
    void animate(element, { height: [height.current, to] }, reduce ? { duration: 0 } : FLUID).then(() => {
      element.style.height = "";
    });
  }, [id, box, animate, reduce]);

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
