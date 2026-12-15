import { cn } from "cn";
import type { CSSProperties } from "react";

/**
 * One grey shape that stands for something still loading. `at` is where it stands from its card's
 * left, so every shape of a card shares one sweep, and `corner` is the corner of what it stands for:
 * a tag (md) or a button (lg).
 */
export function Skel({ at, corner, className, style }: { at: number; corner?: "md" | "lg"; className: string; style?: CSSProperties }) {
  const shape = { ...style, "--skel-at": `${at}px`, "--skel-corner": corner && `var(--radius-${corner})` } as CSSProperties;
  return <span className={cn("skel shrink-0", className)} style={shape} />;
}
