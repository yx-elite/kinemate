/** The cookie that remembers whether the side panel is open on a 3D stage page. A cookie, so the first HTML already has the panel right after a reload. */
export const STAGE_PANEL_COOKIE = "km-stage-panel";

/** Remembers the choice for a year, on this browser only. */
export function rememberStagePanel(open: boolean) {
  document.cookie = `${STAGE_PANEL_COOKIE}=${open ? "open" : "shut"}; path=/; max-age=31536000; samesite=lax`;
}
