"use client";

import type { FacePicked, PickKind } from "@kinemate/viewer";
import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { STAGE_NOTE } from "./stage-card";
import { menuOpen } from "./stage-tools";

/** What the hint at the top of the stage says while you pick a face: what to click, and what was wrong with the last click. */
const PICK_WORDS: Record<PickKind, { label: string; ask: string; missed: string }> = {
  floor: { label: "Floor height", ask: "Click a flat face the machine stands on.", missed: "That face isn't flat. Click one that faces up or down." },
  front: { label: "Front", ask: "Click a face on the front of the machine.", missed: "That face lies flat. Click one on a side of the machine." },
  cut: { label: "Section", ask: "Click a face to cut along.", missed: "Click a face on the machine." },
  move: { label: "Way it moves", ask: "Click a face the move goes square to.", missed: "Click a face on the machine." },
};

type Picking = { kind: PickKind; missed: boolean };

/**
 * Picking a face on the model: for the floor's height, the front, where to cut, or the way a move goes. `missed` while the
 * pointer is over a face that can't be one, or after a click on one, so the hint says why before the
 * click. A face that can is `choose`n. Escape or Cancel stops picking, unless a menu or dialog is
 * open, which Escape closes first, and tells `onStop` which kind of face was not picked. Starting
 * to pick another kind stops the one before the same way.
 */
export function useFacePick(choose: (picked: FacePicked) => void, onStop?: (kind: PickKind) => void) {
  const [picking, setPicking] = useState<Picking>();
  const stop = () => {
    setPicking(undefined);
    if (picking) onStop?.(picking.kind);
  };
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || menuOpen()) return;
    // Before the selection hears it: this Escape only stops picking.
    event.preventDefault();
    stop();
  });
  useEffect(() => {
    if (!picking) return;
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, [picking]);
  const onPick = (picked: FacePicked | null) => {
    setPicking((now) => (picked || !now ? undefined : { ...now, missed: true }));
    if (picked) choose(picked);
  };
  const onHover = (fits: boolean | null) => setPicking((now) => (now && now.missed !== (fits === false) ? { ...now, missed: fits === false } : now));
  const start = (kind: PickKind) => {
    if (picking && picking.kind !== kind) onStop?.(picking.kind);
    setPicking({ kind, missed: false });
  };
  return { picking, start, stop, onPick: picking ? onPick : undefined, onHover };
}

/** The hint at the top of the stage while you pick a face, with a way to stop. */
export function PickHint({ picking: { kind, missed }, onStop }: { picking: Picking; onStop: () => void }) {
  const words = PICK_WORDS[kind];
  return (
    <div role="status" aria-label={words.label} className={STAGE_NOTE}>
      {missed ? words.missed : words.ask}
      <Button variant="link" size="sm" onClick={onStop}>
        Cancel
      </Button>
    </div>
  );
}
