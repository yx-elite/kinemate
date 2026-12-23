"use client";

import type { ModuleSummary } from "@kinemate/schema";
import { Boxes } from "lucide-react";
import { cn } from "cn";
import { useMachineShots } from "./machine-shots";
import { Turntable } from "./turntable";

/**
 * A module's machine in a small studio. Inside a card that turns (`data-turns`) it turns with the pointer, unless it is `still`.
 * A module with no machine yet has an empty place there.
 */
export function MachinePicture({ workspaceId, module, still, className }: { workspaceId: string; module: ModuleSummary; still?: boolean; className?: string }) {
  const shots = useMachineShots(workspaceId, module);
  return (
    <span aria-hidden className={cn("studio", className)} data-empty={shots === null ? "" : undefined} data-waits={shots === undefined ? "" : undefined}>
      {shots ? <Turntable shots={still ? { ...shots, frames: [] } : shots} /> : shots === null && <Boxes strokeWidth={1.5} className="absolute inset-0 m-auto size-[28%] max-h-7 max-w-7 text-muted-foreground/70" />}
    </span>
  );
}
