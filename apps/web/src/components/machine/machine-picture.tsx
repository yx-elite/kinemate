"use client";

import type { ModuleSummary } from "@kinemate/schema";
import { Boxes } from "lucide-react";
import { useRef } from "react";
import { cn } from "cn";
import { useInSight } from "@/hooks/use-in-sight";
import { useMachineShots } from "./machine-shots";
import { Turntable } from "./turntable";

/** How far out of sight a machine gets its picture already, in pixels: about one row of folders. */
const AHEAD = 250;

/**
 * A module's machine in a small studio. Inside a card that turns (`data-turns`) it turns with the pointer, unless it is `still`.
 * A module with no machine yet has an empty place there.
 */
export function MachinePicture({ workspaceId, module, still, className }: { workspaceId: string; module: ModuleSummary; still?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInSight(box, { ahead: AHEAD, first: false });
  const shots = useMachineShots(workspaceId, module, { turns: !still, near });
  return (
    <span ref={box} aria-hidden className={cn("studio", className)} data-empty={shots === null ? "" : undefined} data-waits={shots === undefined ? "" : undefined}>
      {shots ? <Turntable shots={shots} turns={!still} /> : shots === null && <Boxes strokeWidth={1.5} className="absolute inset-0 m-auto size-[28%] max-h-7 max-w-7 text-muted-foreground/70" />}
    </span>
  );
}
