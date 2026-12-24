/** How wide the names stand left of the bars, in pixels, when nothing over them says so. */
export const NAMES = 236;
/** How close, in pixels, a dragged bar snaps to the end or start of another step. */
export const SNAP = 8;
/** Wears what scrolls sideways with the ruler: the chart moves each of these by transform, outside React. */
export const SLIDES = { "data-slides": "" };

/** The ruler's scale, for a row that isn't one of the steps', such as the camera's. */
export type RowScale = {
  /** Where a time stands, on a whole pixel, so edges and marks stay sharp on a plain monitor. */
  px: (seconds: number) => number;
  /** How many pixels a second takes. */
  perSecond: number;
  /** How wide everything that scrolls sideways is. */
  wide: number;
  /** Whether you zoomed in. */
  zoomed: boolean;
  /** How wide the names stand left of the row. */
  names: number;
};
