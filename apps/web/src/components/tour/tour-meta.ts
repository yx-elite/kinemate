import type { TourLook } from "@kinemate/schema";

/** Whether a tour plays: it takes Escape, Space and the arrows for itself. */
export const tourPlaying = () => document.querySelector("[data-tour-plays]") !== null;

/** The three looks of a tour on screen, in the order you pick one. */
export const TOUR_LOOKS: readonly TourLook[] = ["cinema", "caption", "callout"];
