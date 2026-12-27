import { canTrace } from "@kinemate/viewer";
import { useEffect, useState } from "react";

/** Asked once for the whole page: the graphics chip stays the same. */
let asked: Promise<boolean> | undefined;

/** Whether this computer can draw the ray traced style, or undefined until it is known. */
export function useCanTrace() {
  const [can, setCan] = useState<boolean>();
  useEffect(() => {
    void (asked ??= canTrace()).then(setCan);
  }, []);
  return can;
}

/** Brings the ray tracer. It is big, so it comes only once someone looks at a ray traced machine. */
export const loadRays = () => import("@kinemate/viewer/rays");
