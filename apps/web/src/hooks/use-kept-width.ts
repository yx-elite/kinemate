"use client";

import { useKept } from "./use-kept";

/** How wide a card may be: its least, its first and its most width, in pixels. */
export type WidthRange = { least: number; start: number; most: number };

/**
 * How wide you left a card on this browser, kept under `key`, and a way to change it. Always within
 * `range`. The first HTML shows it at its first width.
 */
export function useKeptWidth(key: string, range: WidthRange): [number, (width: number) => void] {
  const [kept, keep] = useKept(key);
  const within = (width: number) => Math.min(range.most, Math.max(range.least, Math.round(width)));
  return [within(Number(kept) || range.start), (next) => keep(String(within(next)))];
}
