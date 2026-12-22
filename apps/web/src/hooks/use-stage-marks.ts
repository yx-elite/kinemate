import type { Drawn } from "@kinemate/viewer";
import { useEffect } from "react";

/**
 * Tells the recipes in globals.css, through marks on <html>, that a 3D stage shows. Off a stage every
 * menu is frosted a little. On one it waits until the 3D view is quick (`drawn`), so a slow one never
 * blurs: menus and stage cards are frosted while a quick view is behind them, never over the plain
 * picture, and no longer once the view lowered its quality because turning was slow, as the blur is
 * drawn again with every picture. Over a dark background on a light page they turn dark too, so their
 * words and lines show.
 */
export function useStageMarks({ drawn, dark, backdropDark }: { drawn: Drawn | undefined; dark: boolean; backdropDark: boolean }) {
  const frost = drawn !== undefined && !drawn.plain && !drawn.lowered;
  useEffect(() => {
    document.documentElement.dataset.stage = "";
    return () => {
      delete document.documentElement.dataset.stage;
    };
  }, []);
  useEffect(() => {
    if (!frost) return;
    document.documentElement.dataset.frost = "";
    if (backdropDark && !dark) document.documentElement.dataset.tone = "dark";
    return () => {
      delete document.documentElement.dataset.frost;
      delete document.documentElement.dataset.tone;
    };
  }, [frost, backdropDark, dark]);
}
