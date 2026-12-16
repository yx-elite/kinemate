/**
 * The title row of a card that floats on the 3D stage, such as Parts, Look and the selected part:
 * 48 px tall, with its button (28 px) 10 px from the top and 10 px from the side.
 */
export const CARD_TITLE_ROW = "flex h-12 shrink-0 items-center gap-2 pr-2.5 pl-3";

/**
 * The name in that row, in the display font. The display font's letters sit high in their line, 1 px
 * above the row's middle (measured), so the name moves down 1 px to look centred beside the button.
 */
export const CARD_TITLE = "translate-y-px font-heading text-[15px] font-semibold tracking-tight";

/**
 * The column at the top middle of the stage, under the bar: notes and the Section card stand here
 * one under another, never on top of each other. On a phone it starts under the row of the Chat and
 * builder chips, so it never covers them. Only what is in it takes the pointer.
 */
export const STAGE_TOP = "pointer-events-none absolute top-15 left-1/2 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col items-center gap-2 max-md:top-14 *:pointer-events-auto";

/**
 * A `veil` note in that column: one line of words and a button 3 px in from its end, such as
 * "Trying a look" or the "Click a face" hint.
 */
export const STAGE_NOTE = "veil flex max-w-full items-center gap-2 py-[3px] pr-[3px] pl-3 text-[13px]";

/**
 * What sits at the bottom of the stage and moves up above the timeline while it shows, such as the
 * tools bar and the view cube: the stage sets `--dock` to the room the timeline takes. Only moved,
 * never laid out again, so the 3D view never stutters.
 */
export const ABOVE_DOCK = "translate-y-[calc(var(--dock,0px)*-1)] transition-transform";
