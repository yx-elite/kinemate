"use client";

import { useEffect } from "react";

/** How long after its last change the window counts as done, in milliseconds. */
const RESTS = 150;

/** While the window changes size, `data-resizing` is on <html>, as when you drag an edge in it (`useResizeEdge`): everything keeps to it at once. */
export function WindowEdge() {
  useEffect(() => {
    const { dataset } = document.documentElement;
    let done: ReturnType<typeof setTimeout> | undefined;
    const follow = () => {
      dataset.resizing = "";
      clearTimeout(done);
      done = setTimeout(() => delete dataset.resizing, RESTS);
    };
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("resize", follow);
      clearTimeout(done);
      delete dataset.resizing;
    };
  }, []);
  return null;
}
