"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { XIcon } from "@/components/icons/x";
import { PanelHead, usePanel } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { buttonVariants } from "@/components/ui/button";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { MachineColours } from "./colour-picker";
import { MaterialsSettings } from "./materials-settings";
import { EVEN, type LookState, TryingWhy } from "./parts";
import { QualitySettings } from "./quality-settings";
import { SceneSettings } from "./scene-settings";

/** The panel on a desk: how wide it may be. Every tab has the same width. */
export const LOOK_WIDTH = { least: 296, start: 320, most: 480 };

/** How wide you left the panel on this browser, and a way to change it. The first HTML shows it as new. */
export const useLookWidth = () => useKeptWidth("km-look-panel", LOOK_WIDTH);

type Tab = "scene" | "materials" | "quality";

const tabs = (): Choice<Tab>[] => [
  { value: "scene", label: t("look.scene.title") },
  { value: "materials", label: t("look.materials.title") },
  { value: "quality", label: t("look.quality.title") },
];

type Props = Omit<Parameters<typeof SceneSettings>[0], "state" | "factoryOpen" | "onFactoryOpen" | "plain"> &
  Omit<Parameters<typeof MaterialsSettings>[0], "onChange" | "onPoint" | "state"> &
  Omit<Parameters<typeof QualitySettings>[0], "onChange" | "state"> & {
    onMaterials: Parameters<typeof MaterialsSettings>[0]["onChange"];
    onQuality: Parameters<typeof QualitySettings>[0]["onChange"];
    /** Hears the paths of the parts in the material under the pointer, to mark them in the 3D view, or none. */
    onPointMaterial: Parameters<typeof MaterialsSettings>[0]["onPoint"];
    /** Hears whether the round handles on the factory floor should show: while the factory's page does. */
    onFactoryHandles: (on: boolean) => void;
    state: LookState;
    /** Why nothing saves here, while the stage shows a saved version or another STEP file. */
    viewingWhy?: string;
    /** Whether the panel shows its own title. Not in a drawer, which has one. */
    titled?: boolean;
    /** Where its title's close button goes: the Model page, the same stage without the settings. */
    closeHref?: string;
    className?: string;
  };

/** The panel's title. Whether what you see is saved shows in each tab's foot. */
export function LookTitle() {
  return <h2 className={cn(CARD_TITLE, "mr-auto")}>{t("pages.look")}</h2>;
}

/**
 * The settings beside the stage for how the machine shows, under the title "Look": the scene
 * around it, what its parts are made of and how fine it is drawn, one tab each. The foot says
 * whether what you see is saved. Selecting a part opens its material.
 */
export function LookPanel({ light, onLight, background, onBackground, style, onStyle, materials, onMaterials, found, selected, copies, quality, onQuality, drawn, onFactoryHandles, onPointMaterial, state, viewingWhy, titled = true, closeHref, className }: Props) {
  // A part selected before the panel opens, such as from the part's card, opens on its material.
  const [tab, setTab] = useState<Tab>(selected === null ? "scene" : "materials");
  const { side } = usePanel();
  const [factoryOpen, setFactoryOpen] = useState(false);
  // The handles on the factory floor show while its page does.
  const handles = tab === "scene" && factoryOpen && background.backdrop === "factory";
  useEffect(() => {
    onFactoryHandles(handles);
    return () => onFactoryHandles(false);
  }, [handles, onFactoryHandles]);
  // A part you click shows its material.
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) {
    setSeen(selected);
    if (selected !== null) setTab("materials");
  }
  const machineColours = useMemo(() => (found?.used ?? []).map(({ colour }) => colour), [found]);
  return (
    <MachineColours value={machineColours}>
      {/* On a side the panel is there before its settings are, so they fade in. */}
      <div className={cn("flex min-h-0 flex-col", side !== null && "card-fresh", className)}>
        {/* The panel's own title row, as on every card on the stage. */}
        {titled && (
          <PanelHead>
            <LookTitle />
            {side === null && closeHref && (
              <Link href={closeHref} aria-label={t("look.close")} className={buttonVariants({ variant: "quiet", size: "icon-sm" })}>
                <XIcon size={16} />
              </Link>
            )}
          </PanelHead>
        )}
        {/* The tabs fill the panel's width, each as wide as the others. */}
        <div className="shrink-0 px-3 pt-1 pb-2">
          <Segmented size="sm" label={t("look.tabs")} value={tab} onChange={setTab} choices={tabs()} className={EVEN} />
        </div>
        {/* The foot of every tab says why a look you try isn't saved. */}
        <TryingWhy value={viewingWhy}>
          {tab === "scene" && <SceneSettings light={light} onLight={onLight} background={background} onBackground={onBackground} style={style} onStyle={onStyle} plain={drawn?.plain ?? false} factoryOpen={factoryOpen} onFactoryOpen={setFactoryOpen} state={state} />}
          {tab === "materials" && <MaterialsSettings materials={materials} onChange={onMaterials} found={found} selected={selected} copies={copies} onPoint={onPointMaterial} state={state} />}
          {tab === "quality" && <QualitySettings quality={quality} onChange={onQuality} drawn={drawn} state={state} />}
        </TryingWhy>
      </div>
    </MachineColours>
  );
}
