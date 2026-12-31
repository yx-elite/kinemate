"use client";

import { useEffect, useState } from "react";
import { TIP_WORDS } from "@/components/tip";
import { Tooltip, TooltipContent } from "@/components/ui/tooltip";

/** As long as the app's other tips wait. */
const WAIT_MS = 400;
/** What is longer than this has its tip at the pointer, not at its middle, which may be far away. */
const LONG = 280;

type Shown = { words: string; side: "top" | "bottom" | "right"; anchor: { getBoundingClientRect: () => DOMRect } };

/** Whether some of its words don't show: cut off at the end of the line, or after the last line there is room for. */
function cut(element: Element) {
  // Words for a screen reader only stand in a box of 1 pixel on purpose.
  if (element.clientWidth <= 1) return false;
  const { overflowX, webkitLineClamp } = getComputedStyle(element);
  if (overflowX !== "hidden" && overflowX !== "clip") return false;
  return element.scrollWidth > element.clientWidth || (webkitLineClamp !== "none" && element.scrollHeight > element.clientHeight);
}

/** Whether the tip has something to say: words that don't stand there already, or not whole. */
const needed = (element: Element, words: string) => !element.textContent.includes(words) || [element, ...element.querySelectorAll("*")].some(cut);

/** Where the tip stands: over the element or under it, and for a row of a menu beside the whole menu, so it never lies on the other rows. */
function placed(element: Element, menu: Element | null, { x, y }: { x: number; y: number }): Pick<Shown, "side" | "anchor"> {
  const box = element.getBoundingClientRect();
  if (menu) {
    const around = menu.getBoundingClientRect();
    return { side: "right", anchor: { getBoundingClientRect: () => new DOMRect(around.x, box.y, around.width, box.height) } };
  }
  const [left, width] = box.width > LONG ? [x, 0] : [box.x, box.width];
  const [top, height] = box.height > LONG ? [y, 0] : [box.y, box.height];
  const side = element.getAttribute("data-says-side") === "bottom" ? "bottom" : "top";
  return { side, anchor: { getBoundingClientRect: () => new DOMRect(left, top, width, height) } };
}

/**
 * The one tip of every element with `data-says`, such as a name that may be cut off or a row of a list with hundreds of them: they
 * share it, so a row costs no more than an attribute. It shows after a moment's rest, and only when it says more than the screen does.
 * It stands over its element, or under it with `data-says-side="bottom"`, such as in the row under the timeline's ruler.
 * It goes at the first click, key or scroll, and while a menu is open only the menu's own rows have one.
 */
export function Says() {
  const [shown, setShown] = useState<Shown | null>(null);
  // The words stay in the tip while it fades out.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let over: Element | null = null;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const hide = () => {
      clearTimeout(waiting);
      setOpen(false);
    };
    const onOver = ({ target, pointerType, buttons, clientX: x, clientY: y }: PointerEvent) => {
      // A button, or a thing with a tip of its own, in a row that says something speaks for itself.
      const next = target instanceof Element ? target.closest("[data-says], [data-base-ui-tooltip-trigger], button, a") : null;
      if (next === over) return;
      over = next;
      hide();
      const words = next?.getAttribute("data-says");
      if (!next || !words || pointerType === "touch" || buttons !== 0) return;
      waiting = setTimeout(() => {
        const menu = next.closest('[role="menu"]');
        if (!next.isConnected || (!menu && document.querySelector('[role="menu"]')) || !needed(next, words)) return;
        setShown({ words, ...placed(next, menu, { x, y }) });
        setOpen(true);
      }, WAIT_MS);
    };
    const onLeave = () => {
      over = null;
      hide();
    };
    const listening = new AbortController();
    const quiet = { signal: listening.signal, capture: true, passive: true };
    document.addEventListener("pointerover", onOver, quiet);
    document.documentElement.addEventListener("pointerleave", onLeave, { signal: listening.signal });
    for (const event of ["pointerdown", "keydown", "wheel", "scroll"]) document.addEventListener(event, hide, quiet);
    window.addEventListener("blur", hide, { signal: listening.signal });
    return () => {
      listening.abort();
      clearTimeout(waiting);
    };
  }, []);
  return (
    <Tooltip open={open} onOpenChange={setOpen} disableHoverablePopup>
      {shown && (
        <TooltipContent anchor={shown.anchor} side={shown.side} className={TIP_WORDS}>
          {shown.words}
        </TooltipContent>
      )}
    </Tooltip>
  );
}
