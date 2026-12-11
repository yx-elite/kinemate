"use client";

import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "cn";
import type { ReactElement, ReactNode, Ref } from "react";

type Props = {
  /** Sizes the box, such as `max-h-72` or `flex-auto`. */
  className?: string;
  /** Lays out what scrolls: its padding, gap and direction. */
  viewportClassName?: string;
  /** The element that scrolls, for code that reads or sets its scroll position. */
  viewportRef?: Ref<HTMLElement>;
  /** Draws the scrolling element as another one, such as a list that needs to know it scrolls. */
  viewport?: ReactElement<Record<string, unknown>>;
  children: ReactNode;
};

/** A bar shows only for the way the content overflows. */
const ORIENTATIONS = ["vertical", "horizontal"] as const;

/**
 * A box that scrolls, with a thin bar that floats over its edge instead of the browser's own: hidden
 * at rest, shown while you scroll or point inside (the `scrollbar` recipe). It takes no room, so the
 * rows keep their width. Every box that scrolls uses it, so every bar looks the same.
 */
export function ScrollArea({ className, viewportClassName, viewportRef, viewport, children }: Props) {
  return (
    <ScrollAreaPrimitive.Root className={cn("relative flex min-h-0 flex-col", className)}>
      <ScrollAreaPrimitive.Viewport ref={viewportRef as Ref<HTMLDivElement>} render={viewport} className={cn("min-h-0 flex-auto overscroll-contain", viewportClassName)}>
        {children}
      </ScrollAreaPrimitive.Viewport>
      {ORIENTATIONS.map((orientation) => (
        <ScrollAreaPrimitive.Scrollbar key={orientation} orientation={orientation} className="scrollbar">
          <ScrollAreaPrimitive.Thumb />
        </ScrollAreaPrimitive.Scrollbar>
      ))}
    </ScrollAreaPrimitive.Root>
  );
}
