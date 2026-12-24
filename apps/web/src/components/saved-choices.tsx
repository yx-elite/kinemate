"use client";

import { AppSettings, type ProviderKind, type RunModel, type SettingsChange } from "@kinemate/schema";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { useNewSaved } from "@/hooks/use-new-saved";
import { useSavedSetting } from "@/hooks/use-saved-setting";
import { api } from "@/lib/api";

/**
 * What you chose that more than one page shows, saved in settings.json on this computer: the Display
 * card's switches for the 3D view, where its panels stand, what you last chose in the Share window, what you pinned, and the model
 * Kinora runs on with each AI.
 */
export type Choices = Pick<AppSettings, "seeThrough" | "floorGrid" | "counters" | "motionArrows" | "arrowSize" | "motionLabels" | "panels" | "textSize" | "share" | "video" | "models" | "pinned">;

/** `provider` is the AI you use now, or null before one is set up. Settings changes it, not a choice here. */
type Saved = { choices: Choices; choose: (change: Partial<Choices>, sent?: SettingsChange) => Promise<void>; chooseModel: (kind: ProviderKind, model: RunModel) => void; error?: string; provider: ProviderKind | null };

const SavedContext = createContext<Saved | null>(null);

/** `data-solid` on <html> makes every see-through surface solid. The page is sent with it set (`layout.tsx`). */
function showSolid(solid: boolean) {
  if (solid) document.documentElement.dataset.solid = "";
  else delete document.documentElement.dataset.solid;
}

/**
 * Holds your choices for the whole app, from the settings the page was sent with, and what is new in
 * them each time it is sent again. A choice shows at once and is saved. Saves go one after another; a
 * failed one puts that choice back to the one last saved and says why.
 */
export function SavedChoices({ saved, provider, children }: { saved: Choices; provider: ProviderKind | null; children: ReactNode }) {
  const [choices, setChoices] = useState(saved);
  const { change: choose, take, error } = useSavedSetting<Choices, SettingsChange>(choices, setChoices, (change) => api.post("settings", AppSettings, change), ["models"]);
  useNewSaved(saved, (before) => take(saved, before));
  // Surfaces turn solid with the choice, and back when a failed save puts it back.
  useEffect(() => showSolid(!choices.seeThrough), [choices.seeThrough]);

  useEffect(() => void (document.documentElement.dataset.text = choices.textSize), [choices.textSize]);

  // Only the one AI's model is sent: the helper keeps the others as saved, also those another window changed.
  const chooseModel = (kind: ProviderKind, model: RunModel) => choose({ models: { [kind]: model } });

  return <SavedContext value={{ choices, choose, chooseModel, error, provider }}>{children}</SavedContext>;
}

export function useSavedChoices(): Saved {
  const saved = useContext(SavedContext);
  if (!saved) throw new Error("useSavedChoices needs <SavedChoices> above it");
  return saved;
}
