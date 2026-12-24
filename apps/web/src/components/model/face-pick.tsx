"use client";

import type { FacePicked, PickKind } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { STAGE_NOTE } from "./stage-card";
import { menuOpen } from "./stage-tools";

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

/** The hint at the top of the stage while you pick a face: what to click, or what was wrong with the last click, and a way to stop. */
export function PickHint({ picking: { kind, missed }, onStop }: { picking: Picking; onStop: () => void }) {
  return (
    <div role="status" aria-label={t(`model.pick.label.${kind}`)} className={STAGE_NOTE}>
      {missed ? t(`model.pick.missed.${kind}`) : t(`model.pick.ask.${kind}`)}
      <Button variant="link" size="sm" onClick={onStop}>
        {t("common.cancel")}
      </Button>
    </div>
  );
}
