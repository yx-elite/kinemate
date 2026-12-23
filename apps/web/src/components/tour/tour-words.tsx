"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/** How words come in as a shot starts: they rise a little and fade in, or only fade for someone who asked for less motion. */
export function useArrive() {
  const reduced = useReducedMotion() ?? false;
  return { initial: { opacity: 0, y: reduced ? 0 : 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: reduced ? 0 : -6 }, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } };
}

/**
 * A shot's title and words as the Cinema look shows them: large and low on the left of the picture, on a
 * dark that rises from its foot. They go by the size of the nearest `tour` container. `foot` is how
 * high the picture's foot stands, such as on the bar along the bottom of the tour, and `kicker` a line
 * over the title. New words come in each time `id` changes.
 */
export function CinemaWords({ id, title, words, kicker, foot = "0px" }: { id: string; title: string; words?: string; kicker?: ReactNode; foot?: string }) {
  const arrive = useArrive();
  return (
    <>
      <div aria-hidden style={{ bottom: foot }} className="pointer-events-none absolute inset-x-0 h-[45%] bg-linear-to-t from-carbon/70 to-transparent" />
      <AnimatePresence mode="wait">
        <motion.div key={id} {...arrive} style={{ bottom: `calc(${foot} + max(28px, 5cqh))` }} className="pointer-events-none absolute left-[max(20px,4cqw)] flex max-w-[min(720px,80cqw)] flex-col gap-3 text-paper">
          {kicker}
          <h2 className="font-heading text-[clamp(24px,3.4cqw,44px)] leading-[1.05] font-semibold tracking-tight text-balance">{title}</h2>
          {words && <p className="max-w-[60ch] text-[clamp(14px,1.35cqw,18px)] leading-relaxed text-pretty text-paper/80">{words}</p>}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

/** A shot's number, title and words as the Caption look shows them, side by side on a dark band along the picture's foot. `now` stands at its end. */
export function CaptionWords({ id, n, title, words, now }: { id: string; n: number; title: string; words?: string; now?: ReactNode }) {
  const arrive = useArrive();
  return (
    <div className="flex min-h-[max(96px,17cqh)] items-center gap-[max(16px,2.5cqw)] px-[max(20px,4cqw)] py-4 text-paper">
      <AnimatePresence mode="wait">
        <motion.div key={id} {...arrive} className="flex min-w-0 flex-1 items-center gap-[max(16px,2.5cqw)]">
          <span aria-hidden className="font-heading text-[clamp(36px,4.6cqw,60px)] leading-none font-semibold text-paper/25 tabular-nums">{String(n).padStart(2, "0")}</span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="truncate font-heading text-[clamp(20px,2.2cqw,28px)] leading-tight font-semibold tracking-tight">{title}</h2>
            {words && <p className="line-clamp-2 max-w-[70ch] text-sm leading-relaxed text-paper/70">{words}</p>}
          </div>
        </motion.div>
      </AnimatePresence>
      {now}
    </div>
  );
}

/** A shot's title and words as the Callout look shows them: a card at the top right of the picture, `top` down from its edge. `now` stands over the title. */
export function CalloutWords({ id, title, words, now, top = "0px" }: { id: string; title: string; words?: string; now?: ReactNode; top?: string }) {
  const arrive = useArrive();
  return (
    <AnimatePresence mode="wait">
      <motion.div key={id} data-callout {...arrive} style={{ top: `calc(${top} + max(20px, 4cqh))` }} className="menu absolute right-[max(20px,4cqw)] flex w-[min(340px,calc(100cqw-40px))] flex-col gap-1.5 p-4">
        {now}
        <h2 className="font-heading text-xl leading-tight font-semibold tracking-tight">{title}</h2>
        {words && <p className="text-[13px] leading-relaxed text-muted-foreground">{words}</p>}
      </motion.div>
    </AnimatePresence>
  );
}
