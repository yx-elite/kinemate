"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { TextSize } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check } from "lucide-react";
import { ErrorNote } from "@/components/error-note";
import { CORNERS_KEY, layoutChoices, layoutOf, type PanelLayout, placesFor } from "@/components/model/panels";
import { notSaved, useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { keep } from "@/hooks/use-kept";

const textSizes = (): { value: TextSize; label: string }[] => [
  { value: "small", label: t("settings.appearance.textSize.small") },
  { value: "larger", label: t("settings.appearance.textSize.larger") },
];

/** Chooses one of the ready-made places, and sends the floating panels back to their corners. */
export function usePanelLayout() {
  const { choices, choose, errors } = useSavedChoices();
  return {
    layout: layoutOf(choices.panels),
    error: notSaved(errors.panels),
    choose(layout: PanelLayout) {
      keep(CORNERS_KEY, "{}");
      choose({ panels: placesFor(layout) });
    },
  };
}

/** Where the panels beside the 3D view stand, as three small pictures of the stage. None is chosen once you dragged a panel elsewhere. */
export function PanelPlacesPicker() {
  const { layout, choose, error } = usePanelLayout();
  return (
    <div className="flex flex-col items-start gap-2">
      <RadioGroup aria-label={t("settings.appearance.panels.name")} value={layout} onValueChange={(next) => choose(next as PanelLayout)} className="grid w-full max-w-md grid-cols-3 gap-3">
        {layoutChoices().map(({ value, label }) => (
          <Radio.Root key={value} value={value} className="pick group flex min-w-0 cursor-pointer flex-col gap-2 p-1 text-center text-[13px] text-muted-foreground transition-colors data-checked:font-medium data-checked:text-foreground">
            <span aria-hidden data-picture className="tiny-stage relative block aspect-[8/5] w-full">
              <TinyPanels layout={value} />
              <span className="absolute top-1/2 left-1/2 hidden size-5 -translate-1/2 place-items-center rounded-full bg-primary text-primary-foreground group-data-checked:grid">
                <Check size={12} strokeWidth={3} />
              </span>
            </span>
            <span>{label}</span>
          </Radio.Root>
        ))}
      </RadioGroup>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** The panels of one layout, drawn small: the timeline along the bottom, and the rest where they stand. */
function TinyPanels({ layout }: { layout: PanelLayout }) {
  const float = layout === "float";
  const part = cn("tiny-panel absolute", float && "tiny-float");
  return (
    <>
      <span className={cn(part, float ? "inset-x-[4%] bottom-[6%] h-[26%]" : "inset-x-0 bottom-0 h-[30%]")} />
      {layout !== "right" && <span className={cn(part, float ? "top-[10%] left-[4%] h-[36%] w-[20%]" : "top-0 left-0 h-[70%] w-[20%]")} />}
      <span className={cn(part, float ? "top-[10%] right-[4%] h-[48%] w-[22%]" : "top-0 right-0 h-[70%] w-[24%]")} />
    </>
  );
}

/** How big the words of those panels are. */
export function TextSizeChoice() {
  const { choices, choose, errors } = useSavedChoices();
  return (
    <div className="flex flex-col items-end gap-2">
      <Segmented label={t("settings.appearance.textSize.name")} value={choices.textSize} onChange={(textSize) => choose({ textSize })} choices={textSizes()} />
      <ErrorNote>{notSaved(errors.textSize)}</ErrorNote>
    </div>
  );
}
