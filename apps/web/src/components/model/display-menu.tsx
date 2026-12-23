"use client";

import type { ArrowSize, Counters } from "@kinemate/schema";
import { cn } from "cn";
import { SlidersHorizontal } from "lucide-react";
import { ErrorNote } from "@/components/error-note";
import { EVEN, Row, Setting } from "@/components/look/parts";
import { useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { usePanelLayout } from "@/components/settings/panel-places";
import { usePhone } from "@/hooks/use-phone";
import { useRoomy } from "@/hooks/use-roomy";
import { BarCard } from "./bar-card";
import { LAYOUT_CHOICES } from "./panels";

/** The counters, in the order they show over the stage. */
const COUNTERS: { key: keyof Counters; label: string }[] = [
  { key: "fps", label: "Frame rate" },
  { key: "draws", label: "Draws" },
  { key: "triangles", label: "Triangles" },
];

/** The sizes the motion arrows come in. */
const ARROW_SIZES: { value: ArrowSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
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
  /** On the Motion page, where the cycle plays: its arrows and labels may show. */
  onMotion?: boolean;
};

/**
 * How the stage shows the model to you: the floor grid, see-through cards, on the Motion page the
 * cycle's arrows and labels, and the counters (frame rate, draws and triangles, each on its own),
 * saved on this computer; and the small parts hidden,
 * on this browser. Never saved for anyone else. Hiding small parts makes a big machine easier to
 * read and faster to turn.
 */
export function DisplayMenu({ counters, onCounters, grid, onGrid, smaller, small, onSmaller, onMotion = false }: Props) {
  /** The stop at or just under the chosen size, so a size kept from before still lands on one. */
  const step = SMALL_STEPS.findLastIndex((size) => size <= smaller);
  const { choices, choose, error } = useSavedChoices();
  const panels = usePanelLayout();
  const phone = usePhone();
  const roomy = useRoomy();
  return (
    <BarCard label="Display" icon={<SlidersHorizontal size={16} />} className="w-68">
        <div className="px-2">
          {roomy && !phone && (
            <div className="pb-1.5">
              <Row label="Panels" info="Where they stand. Drag a panel by its title to move just that one.">
                {panels.layout === null && <span className="text-xs font-normal text-muted-foreground">Your own</span>}
              </Row>
              <Segmented label="Panels" size="sm" className={EVEN} value={panels.layout ?? ""} onChange={(layout) => layout && panels.choose(layout)} choices={LAYOUT_CHOICES} />
            </div>
          )}
          <Row label="Floor grid">
            <Switch label="Floor grid" checked={grid} onChange={onGrid} />
          </Row>
          <Row label="See-through" info="Frosted cards. Off is lighter for a slow computer.">
            <Switch label="See-through" checked={choices.seeThrough} onChange={(on) => choose({ seeThrough: on })} />
          </Row>
          {onMotion && (
            <>
              <Row label="Motion arrows" info="Which way belts and long moves go.">
                <Switch label="Motion arrows" checked={choices.motionArrows} onChange={(on) => choose({ motionArrows: on })} />
              </Row>
              {choices.motionArrows && (
                <Segmented
                  label="Arrow size"
                  size="sm"
                  className={cn(EVEN, "mb-1")}
                  value={choices.arrowSize}
                  onChange={(size) => choose({ arrowSize: size })}
                  choices={ARROW_SIZES}
                />
              )}
              <Row label="Labels" info="Names of belts, moving groups and stations.">
                <Switch label="Labels" checked={choices.motionLabels} onChange={(on) => choose({ motionLabels: on })} />
              </Row>
            </>
          )}
          {COUNTERS.map(({ key, label }) => (
            <Row key={key} label={label}>
              <Switch label={label} checked={counters[key]} onChange={(on) => onCounters({ ...counters, [key]: on })} />
            </Row>
          ))}
          <ErrorNote className="pb-1">{error}</ErrorNote>
        </div>
        <div aria-hidden className={separatorClass} />
        <div className="flex flex-col gap-1.5 p-2">
          <Setting label="Hide small parts" value={smaller ? `Under ${smaller} mm` : "Off"} info="Hides parts smaller than this. Only on this browser.">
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
