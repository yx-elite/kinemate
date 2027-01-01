"use client";

import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "cn";
import { type ReactElement, type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";

type Props = {
  /** Sizes the box, such as `max-h-72` or `flex-auto`. */
  className?: string;
  /** Lays out what scrolls: its padding, gap and direction. */
  viewportClassName?: string;
  /** The element that scrolls, for code that reads or sets its scroll position. */
  viewportRef?: Ref<HTMLElement>;
  /** Draws the scrolling element as another one, such as a list that needs to know it scrolls. */
  viewport?: ReactElement<Record<string, unknown>>;
  /** Fades the words out at an edge while there is more past it, instead of a hard cut (the `scroll-fade` recipe). */
  fade?: boolean;
  /** Stays at the bottom while what is in it grows, as long as you were at the bottom, such as a chat. */
  stick?: boolean;
  /** Tells whether you are at the bottom, or there is nothing to scroll. */
  onBottom?: (atBottom: boolean) => void;
  children: ReactNode;
};

/** A bar shows only for the way the content overflows. */
const ORIENTATIONS = ["vertical", "horizontal"] as const;
/** How close to an edge counts as at it, in pixels. */
const NEAR = 2;

/**
 * A box that scrolls, with a thin bar that floats over its edge instead of the browser's own: hidden
 * at rest, shown while you scroll or point inside (the `scrollbar` recipe). It takes no room, so the
 * rows keep their width. Every box that scrolls uses it, so every bar looks the same.
 */
export function ScrollArea({ className, viewportClassName, viewportRef, viewport, fade, stick, onBottom, children }: Props) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useImperativeHandle(viewportRef, () => box as HTMLElement, [box]);
  const ends = useEnds(box, fade || stick || onBottom !== undefined, stick);
  useEffect(() => onBottom?.(ends.bottom), [ends.bottom]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollAreaPrimitive.Root className={cn("relative flex min-h-0 flex-col", className)}>
      <ScrollAreaPrimitive.Viewport
        ref={setBox}
        render={viewport}
        data-scrolls=""
        data-fade-top={fade && !ends.top ? "" : undefined}
        data-fade-bottom={fade && !ends.bottom ? "" : undefined}
        className={cn("min-h-0 flex-auto overscroll-contain", fade && "scroll-fade", viewportClassName)}
      >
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

/**
 * Whether the box is scrolled to its top and to its bottom, read again as you scroll and as what is
 * in it changes size. With `stick`, a box that was at the bottom stays there when what is in it grows.
 */
function useEnds(box: HTMLDivElement | null, watch: boolean | undefined, stick: boolean | undefined) {
  const [ends, setEnds] = useState({ top: true, bottom: true });
  const atBottom = useRef(true);
  useEffect(() => {
    if (!box || !watch) return;
    let last = box.scrollTop;
    const measure = () => {
      const top = box.scrollTop <= NEAR;
      const bottom = box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR;
      // Content that grew since our own scroll is no reason to let go: only a scroll up is.
      if (bottom || box.scrollTop < last) atBottom.current = bottom;
      last = box.scrollTop;
      setEnds((before) => (before.top === top && before.bottom === bottom ? before : { top, bottom }));
    };
    const grown = () => {
      if (stick && atBottom.current) {
        box.scrollTop = box.scrollHeight;
        last = box.scrollTop;
      }
      measure();
    };
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    const sizes = new ResizeObserver(grown);
    sizes.observe(box);
    for (const child of box.children) sizes.observe(child);
    // Watch only direct children so 10 Hz text ticks inside subtrees don't trigger layout reflows; ResizeObserver catches size changes.
    const changes = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node instanceof Element) sizes.observe(node);
        for (const node of record.removedNodes) if (node instanceof Element) sizes.unobserve(node);
      }
      grown();
    });
    changes.observe(box, { childList: true });
    return () => {
      box.removeEventListener("scroll", measure);
      sizes.disconnect();
      changes.disconnect();
    };
  }, [box, watch, stick]);
  return ends;
}
