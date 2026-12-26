/**
 * How you left a page's layout, remembered on this browser. In cookies, so the first HTML already has it right after a
 * reload and nothing jumps.
 */
export const PAGE_COOKIES = {
  /** Whether the side panel stands beside the page: "open", or away as at first. */
  panel: "km-side-panel",
  /** How wide you dragged the side panel, in pixels. Nothing while it has its usual width. */
  panelWidth: "km-side-width",
  /** Whether the side panel is open over a 3D stage: "open" or "shut". */
  stagePanel: "km-stage-panel",
  /** How a workspace shows its modules. */
  modules: "km-module-view",
} as const;

/** Remembers the choice for a year, on this browser only. */
export function remember(cookie: keyof typeof PAGE_COOKIES, value: string) {
  document.cookie = `${PAGE_COOKIES[cookie]}=${value}; path=/; max-age=31536000; samesite=lax`;
}
