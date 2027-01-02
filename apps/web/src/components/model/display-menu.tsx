"use client";

import { ArrowSize, type Counters } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { ErrorNote } from "@/components/error-note";
import { EVEN, Row, Setting } from "@/components/look/parts";
import { type Choices, notSaved, useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { usePanelLayout } from "@/components/settings/panel-places";
import { usePhone } from "@/hooks/use-phone";
import { useRoomy } from "@/hooks/use-roomy";
import { BarCard } from "./bar-card";
import { layoutChoices } from "./panels";

/** The counters, in the order they show over the stage. */
const COUNTERS = ["fps", "draws", "triangles"] as const satisfies readonly (keyof Counters)[];

/** The choices this card changes, for why one was not saved. */
const CHOICES = ["panels", "floorGrid", "seeThrough", "motionArrows", "arrowSize", "motionLabels", "counters"] as const satisfies readonly (keyof Choices)[];

/** The sizes the motion arrows come in. */
const arrowSizes = () => ArrowSize.options.map((value) => ({ value, label: t(`model.display.arrowSizes.${value}`) }));

/** The sizes the small-parts slider stops at, in mm. 0 hides none. */
const SMALL_STEPS = [0, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500] as const;

type Props = {
  /** Whether the stage counts what its picture costs: the frame rate, draws and triangles may show then. */
  counts?: boolean;
  /** The size in mm below which parts hide (`under`, or 0), and how many hide for it now. Left out where the stage hides none. */
  smallParts?: { under: number; hidden: number; onChange: (mm: number) => void };
  /** On the Motion page, where the cycle plays: its arrows and labels may show. */
  onMotion?: boolean;
  /** Rows before the rest, such as tools the bar has no room for. */
  top?: ReactNode;
};

/**
 * How the stage shows the model to you: where the panels stand, the floor grid, see-through cards, on the
 * Motion page the cycle's arrows and labels, and the counters (frame rate, draws and triangles, each on its
 * own), saved on this computer; and the small parts hidden, on this browser. Never saved for anyone else.
 * Hiding small parts makes a big machine easier to read and faster to turn.
 */
export function DisplayMenu({ counts = false, smallParts, onMotion = false, top }: Props) {
  const { choices, choose, errors } = useSavedChoices();
  const { counters } = choices;
  const panels = usePanelLayout();
  const phone = usePhone();
  const roomy = useRoomy();
  return (
    <BarCard label={t("model.display.name")} icon={<SlidersHorizontal size={16} />} className="w-fit min-w-68">
        {top}
        <div className="px-2">
          {roomy && !phone && (
            <div className="pb-1.5">
              <Row label={t("model.display.panels")} info={t("model.display.panelsAbout")}>
                {panels.layout === null && <span className="text-xs font-normal text-muted-foreground">{t("model.display.panelsOwn")}</span>}
              </Row>
              <Segmented label={t("model.display.panels")} size="sm" className={EVEN} value={panels.layout ?? ""} onChange={(layout) => layout && panels.choose(layout)} choices={layoutChoices()} />
            </div>
          )}
          <Row label={t("model.display.grid")}>
            <Switch label={t("model.display.grid")} checked={choices.floorGrid} onChange={(on) => choose({ floorGrid: on })} />
          </Row>
          <Row label={t("model.display.seeThrough")} info={t("model.display.seeThroughAbout")}>
            <Switch label={t("model.display.seeThrough")} checked={choices.seeThrough} onChange={(on) => choose({ seeThrough: on })} />
          </Row>
          {onMotion && (
            <>
              <Row label={t("model.display.arrows")} info={t("model.display.arrowsAbout")}>
                <Switch label={t("model.display.arrows")} checked={choices.motionArrows} onChange={(on) => choose({ motionArrows: on })} />
              </Row>
              {choices.motionArrows && (
                <Segmented
                  label={t("model.display.arrowSize")}
                  size="sm"
                  className={cn(EVEN, "mb-1")}
                  value={choices.arrowSize}
                  onChange={(size) => choose({ arrowSize: size })}
                  choices={arrowSizes()}
                />
              )}
              <Row label={t("model.display.labels")} info={t("model.display.labelsAbout")}>
                <Switch label={t("model.display.labels")} checked={choices.motionLabels} onChange={(on) => choose({ motionLabels: on })} />
              </Row>
            </>
          )}
          {counts &&
            COUNTERS.map((key) => (
              <Row key={key} label={t(`model.counters.${key}`)}>
                <Switch label={t(`model.counters.${key}`)} checked={counters[key]} onChange={(on) => choose({ counters: { ...counters, [key]: on } })} />
              </Row>
            ))}
          <ErrorNote className="pb-1">{notSaved(CHOICES.map((name) => errors[name]).find(Boolean))}</ErrorNote>
        </div>
        {smallParts && <SmallParts {...smallParts} />}
    </BarCard>
  );
}

/** The slider that hides the parts under a size. */
function SmallParts({ under, hidden, onChange }: NonNullable<Props["smallParts"]>) {
  /** The stop at or just under the chosen size, so a size kept from before still lands on one. */
  const step = SMALL_STEPS.findLastIndex((size) => size <= under);
  return (
    <>
      <div aria-hidden className={separatorClass} />
      <div className="flex flex-col gap-1.5 p-2">
        <Setting label={t("model.display.smallParts")} value={under ? t("model.display.under", { size: under }) : t("model.display.off")} info={t("model.display.smallPartsAbout")}>
          <Slider label={t("model.display.smallParts")} value={step} min={0} max={SMALL_STEPS.length - 1} step={1} onChange={(at) => onChange(SMALL_STEPS[at])} />
        </Setting>
        {/* Always there, so a screen reader hears the first count too; empty at Off, where it takes no room. */}
        <p role="status" className="text-xs text-muted-foreground tabular-nums empty:sr-only">
          {under > 0 && t("model.display.hidden", { count: hidden })}
        </p>
      </div>
    </>
  );
}
