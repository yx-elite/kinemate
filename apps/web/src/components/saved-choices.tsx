"use client";

import { AppSettings } from "@kinemate/schema";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { api } from "@/lib/api";

/** How you see the 3D view: the Display card's switches, saved in settings.json on this computer. */
export type Choices = Pick<AppSettings, "seeThrough" | "floorGrid" | "counters">;

type Saved = { choices: Choices; choose: (change: Partial<Choices>) => void; error?: string };

const SavedContext = createContext<Saved | null>(null);

/** `data-solid` on <html> makes every see-through surface solid. The page is sent with it set (`layout.tsx`). */
function showSolid(solid: boolean) {
  if (solid) document.documentElement.dataset.solid = "";
  else delete document.documentElement.dataset.solid;
}

/**
 * Holds your choices for the whole app, from the settings the page was sent with. A choice shows at
 * once and is saved. Saves go one after another; a failed one puts that choice back and says why.
 */
export function SavedChoices({ saved, children }: { saved: Choices; children: ReactNode }) {
  const [choices, setChoices] = useState(saved);
  const [error, setError] = useState<string>();
  const sending = useRef<Promise<unknown>>(Promise.resolve());

  const choose = (change: Partial<Choices>) => {
    const before = Object.fromEntries(Object.keys(change).map((key) => [key, choices[key as keyof Choices]])) as Partial<Choices>;
    setChoices((now) => ({ ...now, ...change }));
    setError(undefined);
    if (change.seeThrough !== undefined) showSolid(!change.seeThrough);
    const sent = sending.current.then(() => api.post("settings", AppSettings, change));
    sending.current = sent.catch(() => undefined);
    sent.catch((failure: Error) => {
      setChoices((now) => ({ ...now, ...before }));
      if (before.seeThrough !== undefined) showSolid(!before.seeThrough);
      setError(`Not saved. ${failure.message}`);
    });
  };

  return <SavedContext value={{ choices, choose, error }}>{children}</SavedContext>;
}

export function useSavedChoices(): Saved {
  const saved = useContext(SavedContext);
  if (!saved) throw new Error("useSavedChoices needs <SavedChoices> above it");
  return saved;
}
