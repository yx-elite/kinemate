"use client";

import { AppSettings, type Theme } from "@kinemate/schema";
import { Monitor } from "lucide-react";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { MoonIcon } from "@/components/icons/moon";
import { SunIcon } from "@/components/icons/sun";
import { type Choice, Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { api } from "@/lib/api";

const THEMES: Choice<Theme>[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "Same as system", icon: still(Monitor) },
];

/** The theme you chose, and `choose`, which shows a new one at once and saves it. A failed save puts the old one back. */
export function useThemeChoice(saved: Theme) {
  const [theme, setTheme] = useState(saved);
  const [error, setError] = useState<string>();

  async function choose(next: Theme) {
    const before = theme;
    setTheme(next);
    setError(undefined);
    document.documentElement.dataset.theme = next;
    try {
      await api.post("settings", AppSettings, { theme: next });
    } catch (failure) {
      setTheme(before);
      document.documentElement.dataset.theme = before;
      setError(`The theme was not saved. ${(failure as Error).message}`);
    }
  }

  return { theme, choose, error };
}

export function ThemePicker({ saved }: { saved: Theme }) {
  const { theme, choose, error } = useThemeChoice(saved);
  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented label="Theme" value={theme} onChange={choose} choices={THEMES} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
