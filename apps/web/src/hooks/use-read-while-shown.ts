"use client";

import { useEffect, useEffectEvent, useRef } from "react";

/**
 * Calls `read` once the screen shows, again whenever the tab comes back, and every `every` ms while
 * it shows. A hidden tab never asks, so a forgotten tab costs nothing. While one read is still on its
 * way, the next is skipped, so slow answers never pile up or arrive out of order.
 */
export function useReadWhileShown(read: () => Promise<unknown>, every?: number): void {
  const reading = useRef(false);
  const readIfShown = useEffectEvent(() => {
    if (document.hidden || reading.current) return;
    reading.current = true;
    void read().finally(() => {
      reading.current = false;
    });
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
