"use client";

import { AppSettings } from "@kinemate/schema";
import { useState, useSyncExternalStore } from "react";
import { ErrorNote } from "@/components/error-note";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";

const root = () => document.documentElement;

/** `data-solid` on <html> turns every see-through surface solid. The page sends it already set (`layout.tsx`). */
function show(on: boolean) {
  if (on) delete root().dataset.solid;
  else root().dataset.solid = "";
}

function watch(changed: () => void) {
  const watcher = new MutationObserver(changed);
  watcher.observe(root(), { attributes: true, attributeFilter: ["data-solid"] });
  return () => watcher.disconnect();
}

/**
 * Whether menus and cards over the 3D view are frosted and notes see-through, on this computer.
 * `choose` shows the change at once, everywhere on the page, and saves it. A failed save puts it back.
 */
export function useSeeThrough(saved = true) {
  const on = useSyncExternalStore(
    watch,
    () => !("solid" in root().dataset),
    () => saved,
  );
  const [error, setError] = useState<string>();
  async function choose(next: boolean) {
    show(next);
    setError(undefined);
    try {
      await api.post("settings", AppSettings, { seeThrough: next });
    } catch (failure) {
      show(!next);
      setError(`The setting was not saved. ${(failure as Error).message}`);
    }
  }
  return { on, choose, error };
}

export function SeeThroughSwitch({ saved }: { saved: boolean }) {
  const { on, choose, error } = useSeeThrough(saved);
  return (
    <div className="flex flex-col items-end gap-2">
      <Switch label="See-through" checked={on} onChange={choose} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
