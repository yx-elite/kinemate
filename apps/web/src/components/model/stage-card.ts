/**
 * The title row of a card that floats on the 3D stage, such as Parts, Look and the selected part:
 * 48 px tall. Its last button stands 6 px from the side, so its icon ends on the line where the card's
 * fields and values end, 12 px in.
 */
export const CARD_TITLE_ROW = "flex h-12 shrink-0 items-center gap-2 pr-1.5 pl-3";

/** The foot of such a card, with buttons on the card's own left and right lines. */
export const CARD_FOOT = "flex shrink-0 items-center gap-1.5 border-t px-3 py-2";

/** The name in that row, the same on every card and panel of the stage. One step under the module's name, which is the title of them all. */
export const CARD_TITLE = "text-(length:--fs-name) font-semibold";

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
