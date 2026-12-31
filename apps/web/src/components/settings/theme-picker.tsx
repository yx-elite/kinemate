"use client";

import type { Theme } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Monitor } from "lucide-react";
import { useEffect } from "react";
import { ErrorNote } from "@/components/error-note";
import { MoonIcon } from "@/components/icons/moon";
import { SunIcon } from "@/components/icons/sun";
import { useSavedChoices } from "@/components/saved-choices";
import { type Choice, Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { resolvedAppearance } from "@/hooks/use-dark";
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

/** Turns the page to the theme you chose, and back when a failed save puts it back. The desktop app's window follows. */
export function ShownTheme() {
  const { theme } = useSavedChoices().choices;
  useEffect(() => {
    applyTheme(theme);
    window.kinemateDesktop?.showsTheme(theme);
  }, [theme]);
  return null;
}

/** The theme you chose, the same in your menu and in Settings, and `choose`, which shows a new one at once and saves it. A failed save puts the last saved one back. */
export function useThemeChoice() {
  const { choices, choose, errors } = useSavedChoices();
  return { theme: choices.theme, choose: (theme: Theme) => void choose({ theme }), error: errors.theme && t("settings.appearance.theme.notSaved", { why: errors.theme }) };
}

export function ThemePicker() {
  const { theme, choose, error } = useThemeChoice();
  return (
    <div className="flex flex-col items-end gap-2">
      <Segmented label={t("settings.appearance.theme.name")} value={theme} onChange={choose} choices={themes()} />
      <ErrorNote className="max-w-full wrap-anywhere">{error}</ErrorNote>
    </div>
  );
}
