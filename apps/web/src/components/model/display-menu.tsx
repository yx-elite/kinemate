"use client";

import { SlidersHorizontal } from "lucide-react";
import { ErrorNote } from "@/components/error-note";
import { Row, Setting } from "@/components/look/parts";
import { useSeeThrough } from "@/components/settings/see-through";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { BarCard } from "./bar-card";
import type { Counters } from "./readouts";

/** The counters, in the order they show over the stage. */
const COUNTERS: { key: keyof Counters; label: string }[] = [
  { key: "fps", label: "Frame rate" },
  { key: "draws", label: "Draws" },
  { key: "triangles", label: "Triangles" },
];

/** The sizes the small-parts slider stops at, in mm. 0 hides none. */
const SMALL_STEPS = [0, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500] as const;

type Props = {
  counters: Counters;
  onCounters: (counters: Counters) => void;
  grid: boolean;
  onGrid: (shown: boolean) => void;
  /** The size in mm below which parts hide, or 0. */
  smaller: number;
  /** How many parts hide for being small. */
  small: number;
  onSmaller: (mm: number) => void;
};

/**
 * How the stage shows the model to you: the floor grid, see-through cards, the counters (frame rate, draws and
 * triangles, each on its own), and the small parts
 * hidden, never saved for anyone else. Hiding small parts makes a big machine easier to read and
 * faster to turn.
 */
export function DisplayMenu({ counters, onCounters, grid, onGrid, smaller, small, onSmaller }: Props) {
  /** The stop at or just under the chosen size, so a size kept from before still lands on one. */
  const step = SMALL_STEPS.findLastIndex((size) => size <= smaller);
  const seeThrough = useSeeThrough();
  return (
    <BarCard label="Display" icon={<SlidersHorizontal size={16} />} className="w-68">
        <div className="px-2">
          <Row label="Floor grid">
            <Switch label="Floor grid" checked={grid} onChange={onGrid} />
          </Row>
          <Row label="See-through" info="Frosted menus and cards, so the machine shows through. Turn it off if the view feels slow. Kept on this computer, as in Settings.">
            <Switch label="See-through" checked={seeThrough.on} onChange={seeThrough.choose} />
          </Row>
          <ErrorNote className="pb-1">{seeThrough.error}</ErrorNote>
          {COUNTERS.map(({ key, label }) => (
            <Row key={key} label={label}>
              <Switch label={label} checked={counters[key]} onChange={(on) => onCounters({ ...counters, [key]: on })} />
            </Row>
          ))}
        </div>
        <div aria-hidden className={separatorClass} />
        <div className="flex flex-col gap-1.5 p-2">
          <Setting label="Hide small parts" value={smaller ? `Under ${smaller} mm` : "Off"} info="Hides every part shorter than this on its longest side. Only on this browser.">
            <Slider label="Hide small parts" value={step} min={0} max={SMALL_STEPS.length - 1} step={1} onChange={(at) => onSmaller(SMALL_STEPS[at])} />
          </Setting>
          {/* Always there, so a screen reader hears the first count too; empty at Off, where it takes no room. */}
          <p role="status" className="text-xs text-muted-foreground tabular-nums empty:sr-only">
            {smaller > 0 && `${small.toLocaleString("en")} ${small === 1 ? "part" : "parts"} hidden`}
          </p>
        </div>
    </BarCard>
  );
}
