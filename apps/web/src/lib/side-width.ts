/** How wide the open sidebar is, in pixels: at first, and the least and the most you can drag it to. */
export const SIDE_WIDTH = { start: 280, least: 200, most: 420 };

export const clampSideWidth = (width: number) => Math.min(SIDE_WIDTH.most, Math.max(SIDE_WIDTH.least, Math.round(width)));

/** The width you left it at, from its cookie, or the usual one when nothing useful is kept. */
export const sideWidthOf = (kept: string | undefined) => (kept && Number.isFinite(Number(kept)) ? clampSideWidth(Number(kept)) : SIDE_WIDTH.start);

/** What to keep of a width. The usual one is kept as nothing, so it follows when Kinemate's own changes. */
export const keptSideWidth = (width: number) => (width === SIDE_WIDTH.start ? "" : String(width));
