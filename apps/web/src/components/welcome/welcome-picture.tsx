"use client";

import { motion, useReducedMotion } from "motion/react";
import { type RefObject, useState } from "react";
import { cn } from "cn";
import { BrandName } from "@/components/brand-name";
import { FLUID, Turn } from "@/components/reveal";
import { useDark } from "@/hooks/use-dark";
import { AGENT } from "@/lib/agent";
import { BrandMark } from "./opening";
import type { StepName } from "./welcome";

/** What the picture says beside each step: one line, and no more. */
const WORDS: Record<StepName, string> = {
  you: "Your STEP file, in motion.",
  ai: `${AGENT} finds what moves.`,
  machine: "Your file stays on this computer.",
};

/** The left half of the welcome page: a real machine that runs, filmed in Kinemate. `slot` is where the mark of the opening lands. */
export function WelcomePicture({ step, shown, slot }: { step: StepName; shown: boolean; slot: RefObject<HTMLSpanElement | null> }) {
  return (
    <aside aria-label="Kinemate" className="welcome-picture">
      {shown && <Film step={step} />}
      <div aria-hidden className="welcome-veil" />
      <div className="welcome-lockup">
        <span ref={slot} className="block size-7">
          {shown && <BrandMark size={28} />}
        </span>
        <motion.span initial={{ opacity: 0, x: -6 }} animate={shown ? { opacity: 1, x: 0 } : undefined} transition={{ ...FLUID, delay: 0.1 }} className="text-lg max-[959.98px]:hidden">
          <BrandName />
        </motion.span>
      </div>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={shown ? { opacity: 1, y: 0 } : undefined} transition={{ ...FLUID, duration: 0.6, delay: 0.25 }} className="welcome-words">
        <Turn id={step}>
          <p className="font-heading text-[22px] leading-[1.2] font-semibold tracking-tight">{WORDS[step]}</p>
        </Turn>
      </motion.div>
    </aside>
  );
}

/** The film: one robot round that repeats. With less motion asked for, its first picture stands still. */
function Film({ step }: { step: StepName }) {
  const theme = useDark() ? "dark" : "light";
  const still = useReducedMotion();
  const [ready, setReady] = useState<string>();
  return (
    <div data-step={step} className="welcome-film">
      <video
        key={theme}
        src={`/welcome/cell-${theme}.webm`}
        poster={`/welcome/cell-${theme}.webp`}
        autoPlay={!still}
        loop
        muted
        playsInline
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden
        onLoadedData={() => setReady(theme)}
        className={cn(ready === theme && "is-ready")}
      />
    </div>
  );
}
