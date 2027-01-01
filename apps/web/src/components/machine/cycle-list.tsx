"use client";

import { cycleOf, cyclesOf, type SavedMotion, timing } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useMemo, useState } from "react";
import { useThumb } from "@/hooks/use-thumb";
import { cycleName } from "@/lib/cycles";
import { seconds } from "@/lib/module-facts";

/** Which cycle of `motion` a page outside the 3D workspace shows: its main one, until you choose another. `shown` is null for one with no steps. */
export function useShownCycle(motion: SavedMotion | null) {
  const [asked, setAsked] = useState<string>();
  const cycles = useMemo(() => cyclesOf(motion).map((cycle, at) => ({ id: cycle.id, name: cycleName(cycle, at), seconds: timing(cycle.steps).cycle })), [motion]);
  const chosen = cycles.some(({ id }) => id === asked) ? asked : cycles[0]?.id;
  const shown = useMemo(() => {
    const found = motion && cycleOf(motion, chosen);
    return found && found.steps.length > 0 ? found : null;
  }, [motion, chosen]);
  return { cycles, chosen, /** The chosen one as an address says it: nothing for a module with one. */ linked: cycles.length > 1 ? chosen : undefined, shown, choose: setAsked };
}

/** The cycles of a module, one to a row with its time: a click plays it on the machine beside it. Nothing for a module with one. */
export function CycleList({ cycles, chosen, choose, className }: Pick<ReturnType<typeof useShownCycle>, "cycles" | "chosen" | "choose"> & { className?: string }) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[data-checked]", [chosen, cycles]);
  if (cycles.length < 2) return null;
  return (
    <div ref={track} role="group" aria-label={t("timeline.cycles.name")} className={cn("relative isolate flex flex-col gap-0.5", className)}>
      {thumb}
      {cycles.map(({ id, name, seconds: long }) => (
        <button key={id} type="button" aria-pressed={id === chosen} data-checked={id === chosen || undefined} onClick={() => choose(id)} className={cn("item flex h-7 items-center gap-3 px-2 text-[13px]", placed && "segment-flat", id === chosen && "font-medium")}>
          <span data-says={name} className="min-w-0 flex-1 truncate text-left">{name}</span>
          <span className="shrink-0 tabular-nums">{seconds(long)}</span>
        </button>
      ))}
    </div>
  );
}
