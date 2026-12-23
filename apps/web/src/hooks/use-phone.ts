import { useMedia } from "./use-media";

/** Whether the window is phone width, where the sidebar is a row along the top. The first HTML guesses not. */
export const usePhone = () => useMedia("(max-width: 767px)", false);
