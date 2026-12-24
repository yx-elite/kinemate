"use client";

import { AppSettings, type Theme } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Monitor } from "lucide-react";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { MoonIcon } from "@/components/icons/moon";
import { SunIcon } from "@/components/icons/sun";
import { type Choice, Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { resolvedAppearance } from "@/hooks/use-dark";
import { api } from "@/lib/api";
import { lessMotion } from "@/lib/glide";

const SystemIcon = still(Monitor);
const themes = (): Choice<Theme>[] => [
  { value: "light", label: t("settings.appearance.theme.light"), icon: SunIcon },
  { value: "dark", label: t("settings.appearance.theme.dark"), icon: MoonIcon },
  { value: "system", label: t("settings.appearance.theme.system"), icon: SystemIcon },
];

/** The crossfade that runs now, so one that a newer one cut short doesn't clean up after it. */
let latest: ViewTransition | undefined;

/**
 * Applies the theme, using a short GPU snapshot crossfade when supported and motion is allowed.
 *
 * In the choice you clicked, the thumb and each part fade by themselves. The thumb slides, so one
 * picture of the whole old page would show a second thumb where it came from.
 */
function applyTheme(next: Theme) {
  const root = document.documentElement;
  const current = (root.dataset.theme as Theme | undefined) ?? "system";
  const canAnimate =
    typeof document.startViewTransition === "function" &&
    !lessMotion() &&
    resolvedAppearance(current) !== resolvedAppearance(next);

  if (!canAnimate) {
    root.dataset.theme = next;
    return;
  }

  const pieces = [...(document.activeElement?.closest("[role=radiogroup], [role=group]")?.querySelectorAll<HTMLElement>(":scope > :not(input)") ?? [])];
  const name = (of: (index: number) => string) => pieces.forEach((piece, index) => piece.style.setProperty("view-transition-name", of(index)));
  root.dataset.themeTransition = "";
  name((index) => `theme-choice-${index}`);
  const transition = document.startViewTransition(() => {
    root.dataset.theme = next;
  });
  latest = transition;
  transition.finished.finally(() => {
    if (latest !== transition) return;
    delete root.dataset.themeTransition;
    name(() => "");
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
      setError(t("settings.appearance.theme.notSaved", { why: (failure as Error).message }));
    }
  }

  return { theme, choose, error };
}

export function ThemePicker({ saved }: { saved: Theme }) {
  const { theme, choose, error } = useThemeChoice(saved);
  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented label={t("settings.appearance.theme.name")} value={theme} onChange={choose} choices={themes()} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
