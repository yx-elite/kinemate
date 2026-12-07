"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Calls `read` once the screen shows, again whenever the tab comes back, and every `every` ms while
 * it shows. A hidden tab never asks, so a forgotten tab costs nothing.
 */
export function useReadWhileShown(read: () => void, every?: number): void {
  const readIfShown = useEffectEvent(() => {
    if (!document.hidden) read();
  });
  useEffect(() => {
    readIfShown();
    const timer = every === undefined ? undefined : setInterval(() => readIfShown(), every);
    const onShow = () => readIfShown();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [every]);
}
