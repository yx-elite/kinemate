import type { Theme } from "@kinemate/schema";
import { useSyncExternalStore } from "react";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** What the theme actually looks like right now, resolving "system" against the OS preference. */
export function resolvedAppearance(theme: Theme): "light" | "dark" {
  if (theme !== "system") return theme;
  return matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function subscribeTheme(onChange: () => void) {
  const system = matchMedia(DARK_QUERY);
  const chosen = new MutationObserver(onChange);
  system.addEventListener("change", onChange);
  chosen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    system.removeEventListener("change", onChange);
    chosen.disconnect();
  };
}

const isDark = () => resolvedAppearance((document.documentElement.dataset.theme as Theme | undefined) ?? "system") === "dark";

/** Whether the page shows its dark theme: chosen, or "Same as system" on a dark system. The first HTML guesses light. */
export const useDark = () => useSyncExternalStore(subscribeTheme, isDark, () => false);
