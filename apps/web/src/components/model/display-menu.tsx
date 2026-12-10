"use client";

import type { Up } from "@kinemate/schema";
import { Check, Gauge, Grid3x3, Minus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { type Action, ActionMenu } from "@/components/action-menu";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import { z } from "zod";

/** The up axis the builder chose, if any, and the guess from the STEP file's design program. */
export type UpChoice = { chosen?: Up; guess: Up };

const AXES: Up[] = ["z", "y"];

type Props = {
  /** The helper route that saves the module's look. */
  path: string;
  up: UpChoice;
  onUp: (up: UpChoice) => void;
  /** True in the window that builds: its choice of up axis is saved for everyone. */
  canSave: boolean;
  counter: boolean;
  onCounter: (shown: boolean) => void;
  grid: boolean;
  onGrid: (shown: boolean) => void;
};

/**
 * How the stage shows the model. The up axis is for a machine that shows lying down: the builder's
 * choice is saved for everyone, and anyone else's lasts until they leave the page. The floor grid
 * and the frame-rate counter are only ever your own.
 */
export function DisplayMenu({ path, up, onUp: onChange, canSave, counter, onCounter, grid, onGrid }: Props) {
  const shown = up.chosen ?? up.guess;

  async function choose(chosen: Up | undefined) {
    const before = up;
    onChange({ ...up, chosen });
    if (!canSave) return void toast("Only you see this. The builder can save it for everyone.");
    try {
      await api.post(path, z.unknown(), { window: windowId(), up: chosen ?? null });
    } catch (failure) {
      onChange(before);
      toast.error((failure as Error).message);
    }
  }

  const axes: Action[] = AXES.map((axis) => ({ label: `${axis.toUpperCase()} is up`, icon: axis === shown ? Check : Minus, onSelect: () => void choose(axis) }));
  const automatic: Action[] = up.chosen ? [{ label: `Automatic (${up.guess.toUpperCase()})`, icon: RotateCcw, onSelect: () => void choose(undefined) }] : [];
  return (
    <ActionMenu
      label="Display"
      trigger={
        <Button variant="raised" size="icon-sm" aria-label="Display" title="Display" className="size-9">
          <SlidersHorizontal />
        </Button>
      }
      groups={[
        [...axes, ...automatic],
        [
          { label: grid ? "Hide floor grid" : "Show floor grid", icon: Grid3x3, onSelect: () => onGrid(!grid) },
          { label: counter ? "Hide frame rate" : "Show frame rate", icon: Gauge, onSelect: () => onCounter(!counter) },
        ],
      ]}
    />
  );
}
