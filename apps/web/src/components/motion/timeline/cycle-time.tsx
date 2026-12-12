"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { NumberField } from "./number-field";
import { round } from "./words";

/**
 * The cycle time, and how far it is over or under the cycle time you aim for. Click it to set that
 * target, or clear it; only where you may change the motion (`onTarget`).
 */
export function CycleTime({ cycle, target, onTarget }: { cycle: number; target?: number; onTarget?: (target: number | null) => void }) {
  const over = target === undefined ? 0 : cycle - target;
  const words = (
    <>
      Cycle <span className="font-medium tabular-nums">{round(cycle)} s</span>
      {target !== undefined && Math.abs(over) >= 0.05 && <span className={over > 0 ? "text-bad" : "text-muted-foreground"}>{` ${round(Math.abs(over))} s ${over > 0 ? "over" : "under"} target`}</span>}
    </>
  );
  if (!onTarget) {
    return (
      <span className="px-1.5 text-[13px] whitespace-nowrap" aria-label="Cycle time">
        {words}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="quiet" size="sm" aria-label="Cycle time" title="Set the cycle time you aim for" className="font-normal" />}>{words}</PopoverTrigger>
      <PopoverContent aria-label="Target cycle time" side="top" align="end" sideOffset={12} className="flex w-64 flex-col gap-2 p-3 text-[13px]">
        <span className="font-medium">The cycle time you aim for</span>
        <div className="flex items-center justify-between gap-2">
          <NumberField label="Target" value={target ?? Number(cycle.toFixed(1))} unit="s" least={0.1} onCommit={onTarget} />
          {target !== undefined && (
            <Button variant="link" size="sm" onClick={() => onTarget(null)} className="-mr-2.5">
              Clear
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
