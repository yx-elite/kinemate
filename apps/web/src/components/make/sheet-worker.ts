import { layOut, type Resolved, type Sheet, sheetOf } from "@kinemate/make";
import type { MakeSheetView } from "@kinemate/viewer";
import { foldsOf } from "./sheet-fold";

// The drawing of a machine, and the lines it folds with. Both take longer than a picture may, so they are made beside the page.

/** `sheet` is the drawing, when the page has it already. */
export type SheetJob = { n: number; machine: Resolved; sheet: Sheet | null; width: number; height: number };
export type SheetAnswer = { n: number; sheet: Sheet; scale: number; views: MakeSheetView[] };

addEventListener("message", ({ data }: MessageEvent<SheetJob>) => {
  const sheet = data.sheet ?? sheetOf(data.machine);
  const laid = layOut(sheet, data);
  postMessage({ n: data.n, sheet, scale: laid.scale, views: foldsOf(sheet, laid) } satisfies SheetAnswer);
});
