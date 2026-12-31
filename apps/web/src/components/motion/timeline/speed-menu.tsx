"use client";

import { t } from "@kinemate/words";
import { ChevronDown } from "lucide-react";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { type Speed, SPEEDS, speedText } from "./use-player";

/** How fast the cycle plays: a quiet button that says it, and a small menu to change it. */
export function SpeedMenu({ speed, onChange }: { speed: Speed; onChange: (speed: Speed) => void }) {
  return (
    <DropdownMenu>
      <Tip label={t("timeline.dock.speedHint")}>
        <DropdownMenuTrigger render={<Button variant="quiet" size="sm" aria-label={t("timeline.dock.speedNow", { speed: speedText(speed) })} className="group gap-1 px-1.5 text-(length:--fs-row) font-medium text-foreground tabular-nums" />}>
          {speedText(speed)}
          <ChevronDown aria-hidden className="size-3 text-muted-foreground transition-transform duration-200 group-aria-expanded:rotate-180" />
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent side="top" sideOffset={8} className="w-24 min-w-0">
        <DropdownMenuRadioGroup aria-label={t("timeline.dock.speed")} value={speed} onValueChange={(next: string) => onChange(next as Speed)}>
          {SPEEDS.map((value) => (
            <DropdownMenuCheckItem key={value} value={value}>
              <span className="min-w-0 flex-1 tabular-nums">{speedText(value)}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
