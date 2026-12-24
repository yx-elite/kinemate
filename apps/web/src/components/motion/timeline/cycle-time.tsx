"use client";

import { ChevronDown } from "lucide-react";
import { Row } from "@/components/look/parts";
import { CardTop } from "@/components/model/bar-card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NumberField } from "@/components/number-field";
import { round } from "./words";

/**
 * The cycle time, and how far it is over or under the cycle time you aim for. Click it to set that
 * target, or clear it; only where you may change the motion (`onTarget`).
 */
export function CycleTime({ cycle, target, onTarget }: { cycle: number; target?: number; onTarget?: (target: number | null) => void }) {
  const over = target === undefined ? 0 : cycle - target;
  const off = Math.abs(over) >= 0.05;
  const words = (
    <>
      Cycle <span className="font-medium text-foreground tabular-nums">{round(cycle)} s</span>
      {target !== undefined && off && <span className={over > 0 ? "text-bad" : "text-muted-foreground"}>{`${round(Math.abs(over))} s ${over > 0 ? "over" : "under"} target`}</span>}
    </>
  );
  if (!onTarget) {
    return (
      <span className="flex items-center gap-1.5 px-2 text-(length:--fs-row) whitespace-nowrap text-muted-foreground" aria-label="Cycle time">
        {words}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="quiet" size="sm" aria-label="Cycle time" className="group gap-1.5 px-2 text-(length:--fs-row) font-normal" />}>
        {words}
        <ChevronDown aria-hidden className="size-3 transition-transform duration-200 group-aria-expanded:rotate-180" />
      </PopoverTrigger>
      <PopoverContent aria-label="Target cycle time" side="top" align="end" sideOffset={12} className="w-60 gap-0 p-0 text-(length:--fs-name)">
        <CardTop title="Target cycle time" info="The cycle time you aim for. The timeline marks it." />
        <div className="flex flex-col px-3 pb-2">
          <Row label="Target">
            <span className="flex w-28 shrink-0">
              <NumberField label="Target" value={target ?? Number(cycle.toFixed(1))} unit="s" least={0.1} onCommit={onTarget} />
            </span>
          </Row>
          <div className="flex h-9 items-center justify-between gap-2">
            <span role="status" className={over > 0 && off ? "text-xs text-bad" : "text-xs text-muted-foreground"}>
              {target === undefined ? "No target yet" : off ? `${round(Math.abs(over))} s ${over > 0 ? "over" : "under"}` : "On target"}
            </span>
            <Button variant="raised" size="sm" disabled={target === undefined} onClick={() => onTarget(null)}>
              Clear
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
