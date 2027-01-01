import { useSyncExternalStore } from "react";

/** The highest a page may ask for, in pixels: no bar of a page is higher, and the cards must stay in sight. */
const HIGHEST = 200;

/** How many pixels of a shared file's top the page around it covers, as the end of its address says: `#top=56`. Anything else there means none. */
export function topRoomIn(hash: string) {
  const asked = Number(new URLSearchParams(hash.slice(1)).get("top"));
  return asked > 0 ? Math.min(Math.round(asked), HIGHEST) : 0;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
/** The same for this page, also when the page around it changes its mind. */
export const useTopRoom = () => useSyncExternalStore(subscribe, () => topRoomIn(location.hash));
