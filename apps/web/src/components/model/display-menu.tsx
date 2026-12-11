"use client";

import { SlidersHorizontal } from "lucide-react";
import { Row, Setting } from "@/components/look/parts";
import { Button } from "@/components/ui/button";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The sizes the small-parts slider stops at, in mm. 0 hides none. */
const SMALL_STEPS = [0, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500] as const;

type Props = {
  counter: boolean;
  onCounter: (shown: boolean) => void;
  grid: boolean;
  onGrid: (shown: boolean) => void;
  /** The size in mm below which parts hide, or 0. */
  smaller: number;
  /** How many parts hide for being small. */
  small: number;
  onSmaller: (mm: number) => void;
};

/**
 * How the stage shows the model to you: the floor grid, the frame-rate counter, and the small parts
 * hidden, never saved for anyone else. Hiding small parts makes a big machine easier to read and
 * faster to turn.
 */
export function DisplayMenu({ counter, onCounter, grid, onGrid, smaller, small, onSmaller }: Props) {
  /** The stop at or just under the chosen size, so a size kept from before still lands on one. */
  const step = SMALL_STEPS.findLastIndex((size) => size <= smaller);
  return (
    <Popover>
      <Tooltip>
        <PopoverTrigger
          render={
            <TooltipTrigger aria-label="Display" render={<Button variant="quiet" size="icon-sm" />}>
              <SlidersHorizontal size={16} />
            </TooltipTrigger>
          }
        />
        <TooltipContent side="top">Display</TooltipContent>
      </Tooltip>
      <PopoverContent aria-label="Display" side="top" align="end" sideOffset={12} collisionPadding={12} className="w-68 max-w-[calc(100vw-1.5rem)]">
        <div className="px-2">
          <Row label="Floor grid">
            <Switch label="Floor grid" checked={grid} onChange={onGrid} />
          </Row>
          <Row label="Frame rate">
            <Switch label="Frame rate" checked={counter} onChange={onCounter} />
          </Row>
        </div>
        <div aria-hidden className={separatorClass} />
        <div className="flex flex-col gap-1.5 p-2">
          <Setting label="Hide small parts" value={smaller ? `Under ${smaller} mm` : "Off"} info="Hides every part shorter than this on its longest side. Only on this browser.">
            <Slider label="Hide small parts" value={step} min={0} max={SMALL_STEPS.length - 1} step={1} onChange={(at) => onSmaller(SMALL_STEPS[at])} />
          </Setting>
          <p role="status" className="h-4 text-xs text-muted-foreground tabular-nums">
            {smaller > 0 && `${small.toLocaleString("en")} ${small === 1 ? "part" : "parts"} hidden`}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
