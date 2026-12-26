import type { CSSProperties } from "react";
import { cn } from "cn";
import type { MachineShot } from "./machine-shots";

/** The picture of a machine on its card, or in the place of a live one that is still on its way. */
export function MachineStill({ shot, className, style }: { shot: MachineShot; className?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={cn("machine-still", className)} style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser, not a file of the app */}
      <img src={shot} alt="" draggable={false} />
    </span>
  );
}
