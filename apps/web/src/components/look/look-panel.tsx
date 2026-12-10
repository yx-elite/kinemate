"use client";

import { cn } from "cn";
import { useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { useKept } from "@/hooks/use-kept";
import { litBy } from "@kinemate/schema";
import { BackgroundSettings } from "./background-settings";
import { LightSettings } from "./light-settings";
import { HUG } from "./parts";
import { QualitySettings } from "./quality-settings";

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

type Tab = "light" | "background" | "quality";

const TABS: Choice<Tab>[] = [
  { value: "light", label: "Light" },
  { value: "background", label: "Background" },
  { value: "quality", label: "Quality" },
];

type Props = Omit<Parameters<typeof LightSettings>[0], "onChange" | "note"> &
  Omit<Parameters<typeof BackgroundSettings>[0], "onChange" | "note" | "scene"> &
  Omit<Parameters<typeof QualitySettings>[0], "onChange" | "note"> & {
    onLight: Parameters<typeof LightSettings>[0]["onChange"];
    onBackground: Parameters<typeof BackgroundSettings>[0]["onChange"];
    onQuality: Parameters<typeof QualitySettings>[0]["onChange"];
    state: LookState;
    /** Whether the panel shows its own title. Not in a drawer, which has one. */
    titled?: boolean;
    className?: string;
  };

/** The panel's title, and the tag that says whether what you see is saved. */
export function LookTitle({ state }: { state: LookState }) {
  return (
    <>
      <h2 className="text-sm font-semibold">Look</h2>
      <Tag className="ml-auto">
        <span role="status" aria-label="Look">
          {STATE_WORDS[state]}
        </span>
      </Tag>
    </>
  );
}

/**
 * The settings beside the stage for how the machine shows, under the title "Look": its light, the
 * background behind it and its quality, one tab each. The tag says whether what you see is saved.
 */
export function LookPanel({ light, onLight, background, onBackground, quality, onQuality, drawn, grid, onGrid, state, titled = true, className }: Props) {
  const [tab, setTab] = useState<Tab>("light");
  const note = state === "trying" ? "Only the builder can save" : "Changes save by themselves";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {titled && (
        <div className="flex shrink-0 items-center gap-2 px-3 pt-3 pb-3">
          <LookTitle state={state} />
        </div>
      )}
      {/* The tabs fill the panel's width, with the same room around each word. */}
      <div className={cn("shrink-0 px-3 pb-2", !titled && "pt-1")}>
        <Segmented label="Settings" value={tab} onChange={setTab} choices={TABS} className={HUG} />
      </div>
      {tab === "light" && <LightSettings light={light} onChange={onLight} note={note} />}
      {tab === "background" && <BackgroundSettings background={background} onChange={onBackground} scene={litBy(light).scene} note={note} />}
      {tab === "quality" && <QualitySettings quality={quality} onChange={onQuality} drawn={drawn} grid={grid} onGrid={onGrid} note={note} />}
    </div>
  );
}
