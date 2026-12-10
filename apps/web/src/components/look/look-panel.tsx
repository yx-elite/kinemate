"use client";

import { cn } from "cn";
import { useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { LightSettings } from "./light-settings";
import { QualitySettings } from "./quality-settings";

/** How wide the panel is on a desk, in pixels. */
export const LOOK_WIDTH = 320;

/** Whether what you see is saved for everyone, on its way there, or only yours to try. */
export type LookState = "saved" | "saving" | "trying";

const STATE_WORDS: Record<LookState, string> = { saved: "Saved", saving: "Saving", trying: "Not saved" };

type Tab = "light" | "quality";

const TABS: Choice<Tab>[] = [
  { value: "light", label: "Light" },
  { value: "quality", label: "Quality" },
];

type Props = Omit<Parameters<typeof LightSettings>[0], "onChange" | "note"> &
  Omit<Parameters<typeof QualitySettings>[0], "onChange" | "note"> & {
    onLight: Parameters<typeof LightSettings>[0]["onChange"];
    onQuality: Parameters<typeof QualitySettings>[0]["onChange"];
    state: LookState;
    className?: string;
  };

/**
 * The settings beside the stage for how the machine shows: its light and its quality, one tab
 * each. The tag says whether what you see is saved.
 */
export function LookPanel({ light, onLight, quality, onQuality, drawn, grid, onGrid, state, className }: Props) {
  const [tab, setTab] = useState<Tab>("light");
  const note = state === "trying" ? "Only the builder can save" : "Changes save by themselves";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex shrink-0 items-center gap-2 px-1 pt-1">
        <Segmented label="Settings" value={tab} onChange={setTab} choices={TABS} />
        <Tag className="mr-2 ml-auto">
          <span role="status" aria-label="Look">
            {STATE_WORDS[state]}
          </span>
        </Tag>
      </div>
      {tab === "light" ? <LightSettings light={light} onChange={onLight} note={note} /> : <QualitySettings quality={quality} onChange={onQuality} drawn={drawn} grid={grid} onGrid={onGrid} note={note} />}
    </div>
  );
}
