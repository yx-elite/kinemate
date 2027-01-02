"use client";

import type { MakeHandle } from "@kinemate/viewer";
import { type RefObject, useEffect, useRef } from "react";
import { EASING_FLUID, lessMotion } from "@/lib/glide";
import { CursorSign } from "./sheet-cursor";

/** How long she takes from one part to the next, in ms. */
const REACH = 300;

/** Kinora's cursor on the machine in 3D: it stands on the `part` she works on, and stays there while you turn the machine. */
export function PartCursor({ view, part }: { view: RefObject<MakeHandle | null>; part: string }) {
  const cursor = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handle = view.current;
    let fresh = true;
    handle?.watchSpot(part, (x, y) => {
      const element = cursor.current;
      if (!element) return;
      const was = element.style.transform;
      const to = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (was === to) return;
      element.style.transform = to;
      // To another part it glides. With the camera it goes at once, or it would swim behind.
      if (fresh && was && !lessMotion()) {
        const [a = 0, b = 0] = was.match(/-?\d+/g)!.map(Number);
        inner.current?.animate([{ transform: `translate(${a - Math.round(x)}px, ${b - Math.round(y)}px)` }, { transform: "none" }], { duration: REACH, easing: EASING_FLUID });
      }
      fresh = false;
    });
    return () => handle?.watchSpot(null);
  }, [view, part]);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-clip">
      <div ref={cursor} className="absolute">
        <div ref={inner}>
          <CursorSign />
        </div>
      </div>
    </div>
  );
}
