import { useEffect, useRef } from "react";

/** Put it on the sidebar, or a panel, that stands beside the page and glides open and shut by its width. Its `style.width` is the width it glides to. */
export const TAKES_ROOM = { "data-takes-room": "" } as const;

/**
 * For a page that puts more or fewer things to a row by its width. When a panel beside it opens or shuts, the page is laid
 * out for the width it ends with at once, and everything in it with `data-reflow` glides straight from its old place to
 * its new one. Without this, things would first be pushed along by the panel and then jump back. Only `translate` moves.
 * The box needs a style `--row`, how many stand in a row now, on its first child.
 */
export function useReflow<T extends HTMLElement>() {
  const box = useRef<T>(null);
  useEffect(() => {
    const root = box.current;
    const room = root?.parentElement;
    const frame = room?.closest<HTMLElement>("[data-frame]");
    if (!root || !room || !frame) return;
    const less = window.matchMedia("(prefers-reduced-motion: reduce)");
    const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-fluid");
    const row = () => getComputedStyle(root.firstElementChild!).getPropertyValue("--row");
    const places = () => new Map([...root.querySelectorAll<HTMLElement>("[data-reflow]")].map((element) => [element, { x: element.offsetLeft, y: element.offsetTop }]));
    /** The width the page ends with, once every panel beside it has glided to its own. */
    const end = () => {
      // On a phone the sidebar is a row over the page, as wide as the window, so it takes nothing from its width.
      const panels = [...frame.querySelectorAll<HTMLElement>("[data-takes-room]")].filter((panel) => panel.offsetParent !== null && panel.offsetWidth < frame.clientWidth);
      const { paddingLeft, paddingRight } = getComputedStyle(frame);
      return frame.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight) - panels.reduce((sum, panel) => sum + Number.parseFloat(panel.style.width), 0);
    };
    const gliding = new Map<HTMLElement, Animation>();
    let before = { row: row(), width: end(), places: places() };
    const watch = new ResizeObserver(() => {
      const width = end();
      const off = room.clientWidth - width;
      root.style.width = Math.abs(off) > 1 ? `${width}px` : "";
      root.style.marginInline = Math.abs(off) > 1 ? `${off / 2}px` : "";
      const now = { row: row(), width, places: places() };
      const moves = now.row !== before.row || Math.abs(now.width - before.width) > 40;
      const from = before.places;
      before = now;
      if (!moves || less.matches) return;
      for (const [element, to] of now.places) {
        const old = from.get(element);
        if (!old) continue;
        // One that still glides goes on from where it is now.
        const [x = 0, y = 0] = gliding.has(element) ? getComputedStyle(element).translate.split(" ").map((part) => Number.parseFloat(part) || 0) : [];
        gliding.get(element)?.cancel();
        const glide = element.animate({ translate: [`${old.x - to.x + x}px ${old.y - to.y + y}px`, "0px 0px"] }, { duration: 420, easing });
        gliding.set(element, glide);
        glide.onfinish = () => gliding.delete(element);
      }
    });
    watch.observe(room);
    return () => watch.disconnect();
  }, []);
  return box;
}
