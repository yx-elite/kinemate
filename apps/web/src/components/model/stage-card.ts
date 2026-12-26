/** The foot of a card on the 3D stage, with buttons on the card's own left and right lines. */
export const CARD_FOOT = "flex shrink-0 flex-wrap items-center gap-1.5 border-t px-3 py-2";

/** The foot of a panel that says what isn't in its list, one line for each fact (`FootLine`): it stays while the list scrolls. */
export const FOOT_LINES = "flex shrink-0 flex-col border-t py-1 pr-2 pl-3 text-(length:--fs-row) text-muted-foreground";

/** The name of a card or panel of the stage, the same on all. One step under the module's name, which is the title of them all. */
export const CARD_TITLE = "text-(length:--fs-name) font-semibold";

/**
 * The column at the top middle of the stage, under the bar: notes and the Section card stand here
 * one under another, never on top of each other. On a phone it starts under the row of the Chat and
 * builder chips, so it never covers them. Only what is in it takes the pointer.
 */
export const STAGE_TOP = "pointer-events-none absolute inset-x-3 top-15 mx-auto flex w-fit flex-col items-center gap-2 max-md:top-14 *:pointer-events-auto";

/**
 * A `veil` note in that column: one line of words and a button 3 px in from its end, such as
 * "Trying a look" or the "Click a face" hint.
 */
export const STAGE_NOTE = "veil flex max-w-full items-center gap-2 py-[3px] pr-[3px] pl-3 text-[13px]";
