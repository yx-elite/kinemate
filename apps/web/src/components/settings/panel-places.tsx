"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { TextSize } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check } from "lucide-react";
import { ErrorNote } from "@/components/error-note";
import { CORNERS_KEY, layoutChoices, layoutOf, type PanelLayout, placesFor } from "@/components/model/panels";
import { notSaved, useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { LayoutPicture } from "@/components/settings/layout-picture";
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

/** Where the panels beside the 3D view stand, as three small pictures of the page. None is chosen once you dragged a panel elsewhere. */
export function PanelPlacesPicker() {
  const { layout, choose, error } = usePanelLayout();
  return (
    <div className="flex flex-col items-end gap-2">
      <RadioGroup aria-label={t("settings.appearance.panels.name")} value={layout} onValueChange={(next) => choose(next as PanelLayout)} className="-m-1 grid w-136 max-w-[calc(100%+8px)] grid-cols-3 gap-2">
        {layoutChoices().map(({ value, label }) => (
          <Radio.Root key={value} value={value} className="pick group flex min-w-0 cursor-pointer flex-col gap-2 p-1 text-center text-[13px] text-muted-foreground transition-colors data-checked:font-medium data-checked:text-foreground">
            <span aria-hidden data-picture className="tiny-frame relative block">
              <LayoutPicture layout={value} />
              <span className="absolute right-1.5 bottom-1.5 hidden size-4.5 place-items-center rounded-full bg-primary text-primary-foreground group-data-checked:grid">
                <Check size={11} strokeWidth={3.5} />
              </span>
            </span>
            <span>{label}</span>
          </Radio.Root>
        ))}
      </RadioGroup>
      <ErrorNote className="max-w-full wrap-anywhere">{error}</ErrorNote>
    </div>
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
