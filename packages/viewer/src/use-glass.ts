import { type RefObject, useEffect } from "react";
import type { PreviewHandle } from "./model-preview.tsx";

/** Draws the parts at `paths` see-through in the preview behind `view`, in any order and however often each is named, and solid again after. None leaves the view as it is. */
export function useGlass(view: RefObject<PreviewHandle | null>, paths: readonly string[]) {
  // One text for the same parts, so a page that draws again changes nothing.
  const glass = [...new Set(paths)].sort().join("\n");
  useEffect(() => {
    if (!glass) return;
    const handle = view.current;
    handle?.setGlass(glass.split("\n"));
    return () => handle?.setGlass(null);
  }, [glass, view]);
}
