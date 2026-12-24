"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Whether an element shows in the window, or is less than `ahead` pixels from it. `first` is the answer until the
 * browser knows, just after the page is there.
 */
export function useInSight(ref: RefObject<Element | null>, { ahead = 0, first = true } = {}): boolean {
  const [seen, setSeen] = useState(first);
  useEffect(() => {
    // Most pages scroll in a box of their own, and only `scrollMargin` reaches past the edge of one. TypeScript doesn't know it yet.
    const margins = { rootMargin: `${ahead}px`, scrollMargin: `${ahead}px` } as IntersectionObserverInit;
    const watch = new IntersectionObserver((entries) => setSeen(entries.at(-1)!.isIntersecting), margins);
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, [ref, ahead]);
  return seen;
}
