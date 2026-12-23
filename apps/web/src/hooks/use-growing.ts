import { useEffect, useState } from "react";

/** How many rows of a long list are drawn at once, and how many more each time the page has a moment. */
const FIRST = 24;
const MORE = 40;

/**
 * How many of `total` rows to draw now: as many as fill a panel at first, then the rest a few at a time. So a
 * panel with hundreds of rows opens at once, and the page never stands still to make them all.
 */
export function useGrowing(total: number): number {
  const [drawn, setDrawn] = useState(FIRST);
  const whole = drawn >= total;
  useEffect(() => {
    if (whole) return;
    const next = setTimeout(() => setDrawn((now) => now + MORE), 40);
    return () => clearTimeout(next);
  }, [drawn, whole]);
  return drawn;
}
