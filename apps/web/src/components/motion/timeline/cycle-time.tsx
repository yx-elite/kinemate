"use client";

import { t } from "@kinemate/words";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Row } from "@/components/look/parts";
import { CardTop } from "@/components/model/bar-card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NumberField } from "@/components/number-field";
import { drawn } from "@/lib/drawn";
import { round } from "./words";

/**
 * The cycle time, and how far it is over or under the cycle time you aim for. Click it to set that
 * target, or clear it; only where you may change the motion (`onTarget`). `foot` stands at the foot of that card.
 */
export function CycleTime({ cycle, target, onTarget, foot }: { cycle: number; target?: number; onTarget?: (target: number | null) => void; foot?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const over = target === undefined ? 0 : cycle - target;
  const off = Math.abs(over) >= 0.05;
  const seconds = round(Math.abs(over));
  const words = (
    <>
      {drawn("timeline.cycle.now", { time: <span className="font-medium text-foreground tabular-nums">{t("when.seconds", { seconds: round(cycle) })}</span> })}
      {target !== undefined && off && <span className={over > 0 ? "text-bad" : "text-muted-foreground"}>{t(over > 0 ? "timeline.cycle.overTarget" : "timeline.cycle.underTarget", { seconds })}</span>}
    </>
  );
  if (!onTarget) {
    return (
      <span className="flex items-center gap-1.5 px-2 text-(length:--fs-row) whitespace-nowrap text-muted-foreground" aria-label={t("timeline.cycle.name")}>
        {words}
      </span>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="quiet" size="sm" aria-label={t("timeline.cycle.name")} className="group gap-1.5 px-2 text-(length:--fs-row) font-normal" />}>
        {words}
        <ChevronDown aria-hidden className="size-3 transition-transform duration-200 group-aria-expanded:rotate-180" />
      </PopoverTrigger>
      <PopoverContent aria-label={t("timeline.cycle.targetTitle")} side="top" align="end" sideOffset={12} className="w-60 gap-0 p-0 text-(length:--fs-name)">
        <CardTop title={t("timeline.cycle.targetTitle")} info={t("timeline.cycle.targetInfo")} />
        <div className="flex flex-col px-3 pb-2">
          <Row label={t("timeline.cycle.target")}>
            <span className="flex w-28 shrink-0">
              <NumberField label={t("timeline.cycle.target")} value={target ?? Number(cycle.toFixed(1))} unit={t("common.unit.seconds")} least={0.1} onCommit={onTarget} />
            </span>
          </Row>
          <div className="flex h-9 items-center justify-between gap-2">
            <span role="status" className={over > 0 && off ? "text-xs text-bad" : "text-xs text-muted-foreground"}>
              {target === undefined ? t("timeline.cycle.noTarget") : off ? t(over > 0 ? "timeline.cycle.over" : "timeline.cycle.under", { seconds }) : t("timeline.cycle.onTarget")}
            </span>
            <Button variant="raised" size="sm" disabled={target === undefined} onClick={() => onTarget(null)}>
              {t("timeline.cycle.clear")}
            </Button>
          </div>
        </div>
        {foot?.(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}
