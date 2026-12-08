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

/** What the theme actually looks like right now, resolving "system" against the OS preference. */
function resolvedAppearance(theme: Theme): "light" | "dark" {
  if (theme !== "system") return theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Applies the theme, using a short GPU snapshot crossfade when supported and motion is allowed. */
function applyTheme(next: Theme) {
  const root = document.documentElement;
  const current = (root.dataset.theme as Theme | undefined) ?? "system";
  const canAnimate =
    typeof document.startViewTransition === "function" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    resolvedAppearance(current) !== resolvedAppearance(next);

  if (!canAnimate) {
    root.dataset.theme = next;
    return;
  }

  root.dataset.themeTransition = "";
  const transition = document.startViewTransition(() => {
    root.dataset.theme = next;
  });
  transition.finished.finally(() => {
    delete root.dataset.themeTransition;
  });
}

/** The theme you chose, and `choose`, which shows a new one at once and saves it. A failed save puts the old one back. */
export function useThemeChoice(saved: Theme) {
  const [theme, setTheme] = useState(saved);
  const [error, setError] = useState<string>();

  async function choose(next: Theme) {
    const before = theme;
    setTheme(next);
    setError(undefined);
    applyTheme(next);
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
