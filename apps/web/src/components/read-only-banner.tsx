"use client";

import { Eye } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useIconHover } from "@/components/animated-icon";
import { describeLock, type LockStep, useBuilder } from "@/components/builder-state";
import { Button } from "@/components/ui/button";

/** The thin strip over a module that this window can't change. It says why, and what you can do about it. */
export function ReadOnlyBanner() {
  const { state, canEdit, secondsLeft } = useBuilder();
  // Until the helper answers, the window can't change anything, so the banner shows from the start.
  const view = state && describeLock(state, secondsLeft);
  return (
    <AnimatePresence initial={false}>
      {!canEdit && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          {/* On a phone the button goes under the text, across the whole strip. */}
          <div role="status" className="track mb-stack flex items-center gap-[3px] max-sm:flex-col max-sm:items-stretch">
            <p className="flex flex-1 items-center gap-2.5 px-2.5 py-1.5 text-[13px]">
              <Eye aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span>
                <span className="font-medium">You can look, but not change.</span>{" "}
                <span className="text-muted-foreground">{view?.reason ?? "Kinemate is checking who builds this module."}</span>
              </span>
            </p>
            {view?.step && <StepButton step={view.step} />}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function StepButton({ step: { action, label, icon: Icon, wait } }: { step: LockStep }) {
  const { busy, act } = useBuilder();
  const { ref, hover } = useIconHover();
  return (
    <Button variant="raised" size="sm" disabled={busy || !!wait} onClick={() => act(action)} {...hover}>
      <Icon ref={ref} size={16} />
      {wait ? `${label} in ${wait}` : label}
    </Button>
  );
}
