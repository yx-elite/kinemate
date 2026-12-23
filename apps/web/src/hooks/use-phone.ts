import { useSyncExternalStore } from "react";

const PHONE_QUERY = "(max-width: 767px)";

function subscribePhone(onChange: () => void) {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const isPhone = () => window.matchMedia(PHONE_QUERY).matches;

/** Whether the window is phone width, where the sidebar is a row along the top. The first HTML guesses not. */
export const usePhone = () => useSyncExternalStore(subscribePhone, isPhone, () => false);
