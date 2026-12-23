/** Room left of 0 s and right of the cycle's end, in pixels. */
export const PAD = 8;
/** How wide the names stand left of the bars, in pixels. */
export const NAMES = 236;
/** The names beside the ruler and the bars. */
export const COLUMNS = { gridTemplateColumns: `${NAMES}px 1fr` };
/** The room between a bar and the step that follows it on the same row, so two steps in a row read as one line with a seam. */
export const SEAM = 2;
/** How close, in pixels, a dragged bar snaps to the end or start of another step. */
export const SNAP = 8;
/** What scrolls sideways with the ruler: it moves by `--sx`, which the scroll sets without React. */
export const SLIDES = "[transform:translateX(calc(var(--sx,0px)*-1))]";
/**
 * What stands at the playhead, which moves each frame without React: each of these hears where it is
 * as `--x`, on itself only, so a frame restyles only them. Until it first hears, it stands at 0 s.
 */
export const AT_PLAYHEAD = { "data-playhead": "" };
export const PLAYHEAD_X = `var(--x, ${PAD}px)`;

/** The ruler's scale, for a row that isn't one of the steps', such as the camera's. */
export type Scale = {
  /** Where a time stands, on a whole pixel, so edges and marks stay sharp on a plain monitor. */
  px: (seconds: number) => number;
  /** How many pixels a second takes. */
  perSecond: number;
  /** How wide everything that scrolls sideways is. */
  wide: number;
  /** Whether you zoomed in. */
  zoomed: boolean;
};
