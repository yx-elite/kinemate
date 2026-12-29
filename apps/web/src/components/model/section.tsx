"use client";

import type { SectionCut } from "@kinemate/schema";
import { flipped } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { Check, Eraser, FlipVertical2, MousePointerClick, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import { Tool, useDoneKeys } from "./stage-tools";

const AXES = ["X", "Y", "Z"] as const;

/**
 * Where `cut` stands, as the card shows it: on an axis of the drawing, the axis and its place along
 * it in millimetres. A slanted cut has no axis (null), and its place is how far it stands from the
 * drawing's origin along its normal, turned to point the plus way of its first axis. Both read the
 * same for the cut's two sides, so flipping it keeps the number.
 */
function placeOf({ normal, at }: SectionCut): { axis: (typeof AXES)[number] | null; mm: number; toAt: (mm: number) => number } {
  const square = normal.findIndex((part) => Math.abs(part) === 1);
  const sign = Math.sign(normal.find((part) => part !== 0) ?? 1);
  return { axis: square === -1 ? null : AXES[square]!, mm: at * 1000 * sign, toAt: (mm) => (Number(mm.toFixed(1)) / 1000) * sign };
}

/**
 * The machine's cut, and setting it as a tool with OK and Cancel. `open` starts setting it: from
 * the cut there is, or from none, and then a face is picked first. Meanwhile the cut on the stage is
 * a preview with its handle. `done` keeps what it shows, and `cancel` puts back the cut from before
 * `open`, also after `remove` or a saved view took the cut away meanwhile. A cut from the stage
 * itself, a drag, a picked face or a saved view, comes in through `onCut`. It lives only on this
 * page, as the camera does.
 */
export function useSection() {
  const [cut, setCut] = useState<SectionCut | null>(null);
  /** While the cut is set: the cut it started from, which Cancel puts back. */
  const [before, setBefore] = useState<{ cut: SectionCut | null }>();
  return {
    cut,
    editing: before !== undefined,
    onCut: setCut,
    open: () => setBefore({ cut }),
    done: () => setBefore(undefined),
    cancel() {
      if (before) setCut(before.cut);
      setBefore(undefined);
    },
    /** Takes the cut away. The tool stays open, so Cancel can put it back. */
    remove: () => setCut(null),
    /** Picking stopped with no face: with no cut now and none before, there is nothing to set. */
    pickStopped() {
      if (!cut && !before?.cut) setBefore(undefined);
    },
  };
}

type Props = {
  /** The cut it shows, or null once it was removed. */
  cut: SectionCut | null;
  onChange: (cut: SectionCut) => void;
  /** Starts picking another face to cut along. */
  onPick: () => void;
  onRemove: () => void;
  onCancel: () => void;
  onDone: () => void;
};

/**
 * The card at the top middle of the stage while you set the cut: where it stands, which you can
 * type, Flip, another face, and Remove, then Cancel and Done. The cut's handle on the stage moves it
 * too, and the number follows. With no cut, it says so, and another face makes one. Enter is Done,
 * also in the card's own field, where it keeps the typed number first, and Escape is Cancel, unless
 * a menu is open or another field has the keys. On a phone it is narrower: Done is its tick alone.
 */
export function SectionCard({ cut, onChange, onPick, onRemove, onCancel, onDone }: Props) {
  const keys = useDoneKeys<HTMLDivElement>(onDone, onCancel);
  const quiet = (label: string, onClick: () => void, icon: ReactNode, keys?: string) => (
    <Tool label={label} keys={keys} side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={onClick} />}>
      {icon}
    </Tool>
  );
  return (
    <div
      {...keys}
      data-guide={cut ? "cut" : undefined}
      role="group"
      aria-label={t("model.section.name")}
      className="menu flex max-w-full items-center gap-1 p-1"
    >
      <span className="pr-1 pl-2 text-[13px] font-medium max-md:hidden">{t("model.section.name")}</span>
      {cut ? <Place cut={cut} onChange={onChange} /> : <span className="px-2 text-[13px] text-muted-foreground">{t("model.section.none")}</span>}
      {cut && quiet(t("model.section.flip"), () => onChange(flipped(cut)), <FlipVertical2 size={16} />)}
      {quiet(t(cut ? "model.section.pickAnother" : "model.section.pick"), onPick, <MousePointerClick size={16} />)}
      {cut && quiet(t("model.section.remove"), onRemove, <Eraser size={16} />)}
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      {quiet(t("common.cancel"), onCancel, <X size={16} />, "esc")}
      <Tool label={t("common.done")} keys="enter" side="bottom" render={<Button size="sm" onClick={onDone} className="max-sm:w-7 max-sm:px-0" />}>
        <Check />
        <span className="max-sm:hidden">{t("common.done")}</span>
      </Tool>
    </div>
  );
}

/** Where the cut stands: its axis, and its place along it, which you can type. */
function Place({ cut, onChange }: { cut: SectionCut; onChange: (cut: SectionCut) => void }) {
  const { axis, mm, toAt } = placeOf(cut);
  return (
    <>
      <span aria-hidden className="min-w-9 shrink-0 text-center text-xs font-medium text-muted-foreground max-sm:w-6 max-sm:min-w-0">
        {axis ?? t("model.section.along")}
      </span>
      <NumberField label={axis === null ? t("model.section.atSlant") : t("model.section.at", { axis })} value={mm} unit={t("common.unit.mm")} least={-Infinity} onCommit={(next) => onChange({ ...cut, at: toAt(next) })} className="w-32 flex-none max-md:w-24 max-sm:w-20" />
    </>
  );
}
