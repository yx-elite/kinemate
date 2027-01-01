"use client";

import type { SampleState } from "@kinemate/schema";
import { Box } from "lucide-react";
import { useState } from "react";
import { cn } from "cn";

const THEMES = { light: "dark:hidden", dark: "hidden dark:block" } as const;

/**
 * The picture of a sample, in the light every machine stands in. The helper fetches it once and keeps it. A light sweeps
 * over its place until it is there, and an icon stands there when it can't come.
 */
export function SamplePicture({ sample, className }: { sample: SampleState; className?: string }) {
  const [state, setState] = useState<"waits" | "here" | "none">(sample.picture ? "waits" : "none");
  return (
    <span aria-hidden data-picture data-waits={state === "waits" ? "" : undefined} className={cn("studio", className)}>
      {state === "none" ? (
        <Box className="absolute inset-0 m-auto size-[clamp(16px,14%,28px)] text-muted-foreground" />
      ) : (
        Object.entries(THEMES).map(([theme, shown]) => (
          // Lazy, so the browser never asks for the one of the other theme.
          // eslint-disable-next-line @next/next/no-img-element -- It comes from the helper on this computer.
          <img key={theme} src={`/api/samples/${sample.id}/picture?theme=${theme}&of=${sample.picture}`} alt="" loading="lazy" draggable={false} onLoad={() => setState("here")} onError={() => setState("none")} className={cn("absolute inset-0 size-full object-cover transition-opacity duration-300", shown, state === "waits" && "opacity-0")} />
        ))
      )}
    </span>
  );
}
