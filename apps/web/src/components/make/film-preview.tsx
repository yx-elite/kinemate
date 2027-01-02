"use client";

import { layOut, type Resolved, type Sheet } from "@kinemate/make";
import { MakePreview, type MakeSheet } from "@kinemate/viewer";
import { type ComponentProps, useEffect, useMemo, useRef, useState } from "react";
import { createDesk, type Desk } from "./desk";
import { foldOf, keepFolds, keepSheet, knownSheet, paperOf, sheetFor } from "./sheet-fold";
import type { SheetAnswer, SheetJob } from "./sheet-worker";

/** Where the plan's drawing stands on the stage, in pixels. */
export type Paper = { left: number; top: number; width: number; height: number };

/** Waits until the page has nothing better to do. */
function whenIdle(work: () => void): () => void {
  // Safari has no such thing.
  if (!("requestIdleCallback" in window)) {
    const timer = setTimeout(work, 200);
    return () => clearTimeout(timer);
  }
  const asked = requestIdleCallback(work, { timeout: 800 });
  return () => cancelIdleCallback(asked);
}

type Drawn = { machine: Resolved; width: number; height: number; sheet: Sheet; laid: ReturnType<typeof layOut> };
const drawnOf = (machine: Resolved, width: number, height: number): Drawn => {
  const sheet = sheetFor(machine);
  return { machine, width, height, sheet, laid: layOut(sheet, { width, height }) };
};

/** The drawing of `machine` with the lines it folds with, worked out beside the page. Until it is there, the one before stays. */
function useDrawn(machine: Resolved | null, width: number, height: number): Drawn | null {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const desk = useRef<Desk<SheetJob> | null>(null);
  useEffect(() => {
    // eslint-disable-next-line i18next/no-literal-string -- a file, and the bundler finds it only when it is written out here
    const worker = new Worker(new URL("./sheet-worker.ts", import.meta.url), { type: "module" });
    desk.current = createDesk<SheetJob, SheetAnswer>(worker, ({ sheet, scale, views }, { machine, width, height }) => {
      keepSheet(machine, sheet);
      const drawn = drawnOf(machine, width, height);
      keepFolds(drawn.sheet, scale, views);
      setDrawn(drawn);
      return true;
    });
    return () => desk.current?.end();
  }, []);
  useEffect(() => {
    if (machine && width > 0) return whenIdle(() => desk.current?.ask({ machine, sheet: knownSheet(machine), width, height }));
  }, [machine, width, height]);
  return drawn;
}

/**
 * The machine in 3D, with its drawing as it stands on `paper`, which folds into it. The drawing is worked out beside the page. Only while the page shows it
 * (`flat`), or when it `folds` already, it must be the machine's own at once. `build` is how the parts come in.
 */
export function FilmPreview({ machine, paper, flat, folds, build, reach, ...view }: Omit<ComponentProps<typeof MakePreview>, "sheet"> & { machine: Resolved | null; paper: Paper | null; flat: boolean; folds: boolean }) {
  const { left = 0, top = 0, width = 0, height = 0 } = paper ?? {};
  const ready = useDrawn(machine, width, height);
  const own = ready?.machine === machine && ready?.width === width && ready.height === height;
  const now = useMemo(() => (machine && width > 0 && !own && (flat || folds) ? drawnOf(machine, width, height) : null), [machine, width, height, own, flat, folds]);
  const drawn = machine && width > 0 ? (now ?? ready) : null;
  const whole = folds || drawn === ready;
  const sheet = useMemo((): MakeSheet | null => {
    if (!drawn) return null;
    const at = { left, top };
    return whole ? foldOf(drawn.sheet, drawn.laid, at) : { ...paperOf(drawn.sheet, drawn.laid, at), views: [] };
  }, [drawn, whole, left, top]);
  const room = build?.reach;
  const around = room && reach ? { from: reach.from.map((x, i) => Math.min(x, room.from[i]!)) as unknown as typeof reach.from, to: reach.to.map((x, i) => Math.max(x, room.to[i]!)) as unknown as typeof reach.to } : reach;
  return <MakePreview {...view} reach={around} build={build} sheet={sheet} />;
}
