"use client";

import { placedAfter, placedBy, type PlacementChange, type PlacementChoice, type Side, SIDES, type Up } from "@kinemate/schema";
import type { FaceKind, PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { Eye, MousePointerClick, Rotate3d, RotateCcw } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { EVEN, Group } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";

/** The placement the builder chose, and the up axis Kinemate guessed from the STEP file's design program. */
export type SavedPlacement = { chosen: PlacementChoice; guess: Up };

/**
 * How the machine stands, and a way to change it, which takes effect at once. In the window that
 * builds (`canSave`) each change is saved to `path` for everyone, and put back when that fails.
 * Anyone else's lasts until they leave the page.
 */
export function usePlacement(path: string, { chosen: saved, guess }: SavedPlacement, canSave: boolean) {
  const [chosen, setChosen] = useState(saved);
  async function change(made: PlacementChange) {
    const before = chosen;
    const next = placedAfter(chosen, guess, made);
    setChosen(next);
    if (!canSave) return void toast("Only you see this. The builder can save it for everyone.");
    try {
      await api.post(path, z.unknown(), { window: windowId(), placement: { ...next, format: 1 } });
    } catch (failure) {
      setChosen(before);
      toast.error((failure as Error).message);
    }
  }
  return { chosen, placed: placedBy(chosen, guess), change };
}

/** What the hint at the top of the stage says while you pick a face: what to click, and what was wrong with the last click. */
const PICK_WORDS: Record<FaceKind, { label: string; ask: string; missed: string }> = {
  floor: { label: "Floor height", ask: "Click a flat face the machine stands on.", missed: "That face isn't flat. Click one that faces up or down." },
  front: { label: "Front", ask: "Click a face on the front of the machine.", missed: "That face lies flat. Click one on a side of the machine." },
};

type Picking = { kind: FaceKind; missed: boolean };

/**
 * Picking a face on the model, for the floor's height or the front: `missed` after a click on a face
 * that can't be one. A face that can is `choose`n. Escape stops picking, unless a menu or dialog
 * is open, which Escape closes first.
 */
export function useFacePick(choose: (change: PlacementChange) => void) {
  const [picking, setPicking] = useState<Picking>();
  useEffect(() => {
    if (!picking) return;
    // Before the selection hears it: this Escape only stops picking.
    const stop = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      setPicking(undefined);
    };
    window.addEventListener("keydown", stop, { capture: true });
    return () => window.removeEventListener("keydown", stop, { capture: true });
  }, [picking]);
  const onPick = (change: PlacementChange | null) => {
    setPicking((now) => (change || !now ? undefined : { ...now, missed: true }));
    if (change) choose(change);
  };
  return { picking, start: (kind: FaceKind) => setPicking({ kind, missed: false }), stop: () => setPicking(undefined), onPick: picking ? onPick : undefined };
}

/** The hint at the top of the stage while you pick a face, with a way to stop. */
export function PickHint({ picking: { kind, missed }, onStop }: { picking: Picking; onStop: () => void }) {
  const words = PICK_WORDS[kind];
  return (
    <div role="status" aria-label={words.label} className="veil absolute top-15 left-1/2 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 py-[3px] pr-[3px] pl-3 text-[13px] max-md:top-3">
      {missed ? words.missed : words.ask}
      <Button variant="link" size="sm" onClick={onStop}>
        Cancel
      </Button>
    </div>
  );
}

/** A side as an engineer writes it, such as "−Y", with a real minus sign. */
const sideText = (side: Side) => side.replace("-", "−").toUpperCase();

const UPS = [
  { value: "z", label: "Z points up" },
  { value: "y", label: "Y points up" },
] as const;

type Props = {
  chosen: PlacementChoice;
  placed: ReturnType<typeof placedBy>;
  onChange: (change: PlacementChange) => void;
  /** Starts picking a face on the model. */
  onPick: (kind: FaceKind) => void;
  view: RefObject<PreviewHandle | null>;
};

/**
 * The Placement button in the stage's bar, and the small menu it opens above the bar: how the machine
 * stands in the world, as three short questions. Which axis of its drawing is up, which side is its
 * front, and where the floor is. The front is one of the four sides along the floor: chosen
 * directly, taken from the side the camera looks at, or clicked on a face. A face for the front or
 * the floor is clicked on the model, so the menu closes meanwhile.
 */
export function PlacementCard({ chosen, placed, onChange, onPick, view }: Props) {
  const [open, setOpen] = useState(false);
  const pick = (kind: FaceKind) => {
    setOpen(false);
    onPick(kind);
  };
  const takeView = () => {
    const front = view.current?.frontInView();
    if (front) onChange({ front });
    else toast("Turn the camera to look at a side of the machine, not from above or below.");
  };
  const sides = SIDES[placed.up].map((side) => ({ value: side, label: sideText(side) }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <PopoverTrigger
          render={
            <TooltipTrigger aria-label="Placement" render={<Button variant="quiet" size="icon-sm" />}>
              <Rotate3d size={16} />
            </TooltipTrigger>
          }
        />
        <TooltipContent side="top">Placement</TooltipContent>
      </Tooltip>
      <PopoverContent aria-label="Placement" side="top" align="end" sideOffset={12} collisionPadding={12} className="w-76 max-w-[calc(100vw-1.5rem)]">
        <Question label="Which way is up" info="The axis of the drawing that points to the sky." value={chosen.up ? undefined : "From the file"}>
          <Segmented label="Up axis" value={placed.up} onChange={(up) => onChange({ up })} choices={UPS} className={EVEN} />
        </Question>
        <Line />
        <Question label="Which side is the front" info="The side of the machine people work at.">
          <Segmented label="Front side" value={placed.front} onChange={(front) => onChange({ front })} choices={sides} className={cn(EVEN, "font-mono")} />
          <div className={TWO}>
            <Button variant="raised" onClick={takeView}>
              <Eye />
              Use this view
            </Button>
            <Button variant="raised" onClick={() => pick("front")}>
              <MousePointerClick />
              Click a face
            </Button>
          </div>
        </Question>
        <Line />
        <Question label="Where the floor is" info="The flat face the machine stands on, such as the bottom of its feet." value={placed.floor === undefined ? "Lowest point" : `${placed.floor.toLocaleString("en")} mm`}>
          <div className={TWO}>
            <Button variant="raised" onClick={() => pick("floor")}>
              <MousePointerClick />
              Click a face
            </Button>
            <Button variant="raised" disabled={placed.floor === undefined} onClick={() => onChange({ floor: undefined })}>
              <RotateCcw />
              Lowest point
            </Button>
          </div>
        </Question>
      </PopoverContent>
    </Popover>
  );
}

/** Two buttons side by side, as wide as each other, filling the menu's width. */
const TWO = "grid grid-cols-2 gap-1.5";

/** The thin line between two questions, as between the groups of a menu. */
const Line = () => <div aria-hidden className="-mx-1 my-1 h-px bg-border/60" />;

/** One question of the menu: its name, an "i" and the current answer on the right, and its controls under it, full width. */
function Question({ label, info, value, children }: { label: string; info: string; value?: string; children: ReactNode }) {
  return (
    <div className="p-2">
      <Group label={label} info={info} action={value && <span className="text-xs text-muted-foreground tabular-nums">{value}</span>}>
        {(id) => (
          <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
            {children}
          </div>
        )}
      </Group>
    </div>
  );
}
