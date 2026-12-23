import { type RefObject, useLayoutEffect, useState } from "react";

/** How wide and high an element is, in pixels, kept up to date as it changes. Null before it is drawn. */
export function useBox(ref: RefObject<HTMLElement | null>, on = true): { width: number; height: number } | null {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !on) return;
    const measure = () => setBox((was) => (was?.width === element.offsetWidth && was.height === element.offsetHeight ? was : { width: element.offsetWidth, height: element.offsetHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, [ref, on]);
  return box;
}
