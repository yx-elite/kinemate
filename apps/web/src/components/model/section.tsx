"use client";

import type { SectionCut } from "@kinemate/schema";
import { flipped } from "@kinemate/viewer";
import { Check, Eraser, FlipVertical2, MousePointerClick, X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import { menuOpen, Tool, typing } from "./stage-tools";

const AXES = ["X", "Y", "Z"] as const;

/**
 * Where `cut` stands, as the card shows it: on an axis of the drawing, the axis and its place along
 * it in millimetres, so flipping it keeps the number. A slanted cut has no axis, and its place is
 * how far it stands from the drawing's origin along its own normal.
 */
function placeOf({ normal, at }: SectionCut): { axis: string; mm: number; toAt: (mm: number) => number } {
  const square = normal.findIndex((part) => Math.abs(part) === 1);
  const sign = square === -1 ? 1 : normal[square]!;
  return { axis: square === -1 ? "Along" : AXES[square]!, mm: at * 1000 * sign, toAt: (mm) => (Number(mm.toFixed(1)) / 1000) * sign };
}

/**
 * The machine's cut, and setting it as a tool with OK and Cancel. `open` starts setting it: from
 * the cut there is, or from none, and then a face is picked first. Meanwhile the cut on the stage is
 * a preview with its handle. `done` keeps it, `cancel` puts back the cut from before `open`, and
 * `remove` takes it away. A cut from the stage itself, a drag or a saved view, comes in through
 * `onCut`. It lives only on this page, as the camera does.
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
    remove() {
      setCut(null);
      setBefore(undefined);
    },
    /** A picked face's cut. */
    picked: setCut,
    /** Picking stopped with no face: with no cut yet, there is nothing to set. */
    pickStopped() {
      if (!cut) setBefore(undefined);
    },
  };
}

type Props = {
  cut: SectionCut;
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
 * too, and the number follows. Enter is Done, also in the card's own field, where it keeps the typed
 * number first, and Escape is Cancel, unless a menu is open or another field has the keys.
 */
export function SectionCard({ cut, onChange, onPick, onRemove, onCancel, onDone }: Props) {
  const { axis, mm, toAt } = placeOf(cut);
  const card = useRef<HTMLDivElement>(null);
  /** Enter is Done and Escape is Cancel. Says whether the key was one of them. */
  const finish = (key: string) => {
    if (key === "Enter") onDone();
    else if (key === "Escape") onCancel();
    else return false;
    return true;
  };
  // Keys pressed elsewhere on the page, heard before the selection does: this Escape only cancels the cut.
  const press = useEffectEvent((event: KeyboardEvent) => {
    const inCard = event.target instanceof Node && card.current?.contains(event.target);
    if (inCard || event.defaultPrevented || typing(event.target) || menuOpen()) return;
    if (finish(event.key)) event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, []);
  const quiet = (label: string, onClick: () => void, icon: ReactNode, keys?: [string, string]) => (
    <Tool label={label} keys={keys} side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={onClick} />}>
      {icon}
    </Tool>
  );
  return (
    <div
      ref={card}
      role="group"
      aria-label="Section"
      // Keys pressed in the card: after its field, so Enter keeps the typed number first.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLButtonElement) return;
        if (!finish(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      className="menu flex max-w-full items-center gap-1 p-1"
    >
      <span className="pr-1 pl-2 text-[13px] font-medium max-md:hidden">Section</span>
      <span aria-hidden className="w-9 shrink-0 text-center font-mono text-xs text-muted-foreground">
        {axis}
      </span>
      <NumberField label={`Section at ${axis}`} value={mm} unit="mm" least={-Infinity} onCommit={(next) => onChange({ ...cut, at: toAt(next) })} className="w-32 flex-none max-md:w-24" />
      {quiet("Flip", () => onChange(flipped(cut)), <FlipVertical2 size={16} />)}
      {quiet("Pick another face", onPick, <MousePointerClick size={16} />)}
      {quiet("Remove the section", onRemove, <Eraser size={16} />)}
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      {quiet("Cancel", onCancel, <X size={16} />, ["Esc", "Escape"])}
      <Tool label="Done" keys={["↵", "Enter"]} side="bottom" render={<Button size="sm" onClick={onDone} />}>
        <Check />
        Done
      </Tool>
    </div>
  );
}
