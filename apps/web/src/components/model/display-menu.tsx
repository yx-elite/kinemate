"use client";

import { Gauge, Grid3x3, SlidersHorizontal } from "lucide-react";
import { ActionMenu } from "@/components/action-menu";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Props = {
  counter: boolean;
  onCounter: (shown: boolean) => void;
  grid: boolean;
  onGrid: (shown: boolean) => void;
};

/** How the stage shows the model to you: the floor grid and the frame-rate counter, never saved for anyone else. */
export function DisplayMenu({ counter, onCounter, grid, onGrid }: Props) {
  return (
    <Tooltip>
      <ActionMenu
        label="Display"
        offset={12}
        trigger={
          <TooltipTrigger aria-label="Display" render={<Button variant="quiet" size="icon-sm" />}>
            <SlidersHorizontal size={16} />
          </TooltipTrigger>
        }
        groups={[
          [
            { label: grid ? "Hide floor grid" : "Show floor grid", icon: Grid3x3, onSelect: () => onGrid(!grid) },
            { label: counter ? "Hide frame rate" : "Show frame rate", icon: Gauge, onSelect: () => onCounter(!counter) },
          ],
        ]}
      />
      <TooltipContent side="top">Display</TooltipContent>
    </Tooltip>
  );
}
