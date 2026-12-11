"use client";

import { cn } from "cn";
import Link from "next/link";
import { useEffect, useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { XIcon } from "@/components/icons/x";
import { CARD_TITLE, CARD_TITLE_ROW } from "@/components/model/stage-card";
import { Tag } from "@/components/tag";
import { buttonVariants } from "@/components/ui/button";
import { useKept } from "@/hooks/use-kept";
import { MaterialsSettings } from "./materials-settings";
import { EVEN } from "./parts";
import { QualitySettings } from "./quality-settings";
import { SceneSettings } from "./scene-settings";

/** The panel on a desk: how wide it may be. Every tab has the same width. */
export const LOOK_WIDTH = { least: 296, start: 320, most: 480 };

const KEPT = "km-look-panel";

/** How wide you left the panel on this browser, and a way to change it. The first HTML shows it as new. */
export function useLookWidth(): [number, (width: number) => void] {
  const [kept, keep] = useKept(KEPT);
  const width = Math.min(LOOK_WIDTH.most, Math.max(LOOK_WIDTH.least, Math.round(Number(kept)) || LOOK_WIDTH.start));
  return [width, (next) => keep(String(Math.min(LOOK_WIDTH.most, Math.max(LOOK_WIDTH.least, Math.round(next)))))];
}

/** Whether what you see is saved for everyone, on its way there, or only yours to try. */
export type LookState = "saved" | "saving" | "trying";

const STATE_WORDS: Record<LookState, string> = { saved: "Saved", saving: "Saving", trying: "Not saved" };

type Tab = "scene" | "materials" | "quality";

const TABS: Choice<Tab>[] = [
  { value: "scene", label: "Scene" },
  { value: "materials", label: "Materials" },
  { value: "quality", label: "Quality" },
];

type Props = Omit<Parameters<typeof SceneSettings>[0], "note" | "factoryOpen" | "onFactoryOpen"> &
  Omit<Parameters<typeof MaterialsSettings>[0], "onChange" | "note"> &
  Omit<Parameters<typeof QualitySettings>[0], "onChange" | "note"> & {
    onMaterials: Parameters<typeof MaterialsSettings>[0]["onChange"];
    onQuality: Parameters<typeof QualitySettings>[0]["onChange"];
    /** Hears whether the round handles on the factory floor should show: while the factory's page does. */
    onFactoryHandles: (on: boolean) => void;
    state: LookState;
    /** Whether the panel shows its own title. Not in a drawer, which has one. */
    titled?: boolean;
    /** Where its title's close button goes: the Model page, the same stage without the settings. */
    closeHref?: string;
    className?: string;
  };

/** The panel's title, and the tag that says whether what you see is saved. */
export function LookTitle({ state }: { state: LookState }) {
  return (
    <>
      <h2 className={CARD_TITLE}>Look</h2>
      <Tag className="ml-auto">
        <span role="status" aria-label="Look">
          {STATE_WORDS[state]}
        </span>
      </Tag>
    </>
  );
}

/**
 * The settings beside the stage for how the machine shows, under the title "Look": the scene
 * around it, what its parts are made of and how fine it is drawn, one tab each. The tag says
 * whether what you see is saved. Selecting a part opens its material.
 */
export function LookPanel({ light, onLight, background, onBackground, materials, onMaterials, found, selected, copies, quality, onQuality, drawn, grid, onGrid, onFactoryHandles, state, titled = true, closeHref, className }: Props) {
  // A part selected before the panel opens, such as from the part's card, opens on its material.
  const [tab, setTab] = useState<Tab>(selected === null ? "scene" : "materials");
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
  const note = state === "trying" ? "Only the builder can save" : "Changes save by themselves";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {/* The panel's own title row, as on every card on the stage. */}
      {titled && (
        <div className={CARD_TITLE_ROW}>
          <LookTitle state={state} />
          {closeHref && (
            <Link href={closeHref} aria-label="Close the look settings" className={buttonVariants({ variant: "quiet", size: "icon-sm" })}>
              <XIcon size={16} />
            </Link>
          )}
        </div>
      )}
      {/* The tabs fill the panel's width, each as wide as the others. */}
      <div className="shrink-0 px-3 pt-1 pb-2">
        <Segmented size="sm" label="Settings" value={tab} onChange={setTab} choices={TABS} className={EVEN} />
      </div>
      {tab === "scene" && <SceneSettings light={light} onLight={onLight} background={background} onBackground={onBackground} factoryOpen={factoryOpen} onFactoryOpen={setFactoryOpen} note={note} />}
      {tab === "materials" && <MaterialsSettings materials={materials} onChange={onMaterials} found={found} selected={selected} copies={copies} note={note} />}
      {tab === "quality" && <QualitySettings quality={quality} onChange={onQuality} drawn={drawn} grid={grid} onGrid={onGrid} note={note} />}
    </div>
  );
}
