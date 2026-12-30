"use client";

import { placedAfter, placedBy, type PlacementChange, type PlacementChoice, type Side, SIDES, type Up } from "@kinemate/schema";
import type { FaceKind, PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { Eye, MousePointerClick, Rotate3d, RotateCcw } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { EVEN, Group } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useLandsBeforeVersion } from "@/hooks/use-lands-before-version";
import { same, useNewSaved, useOwnSaves } from "@/hooks/use-new-saved";
import { useUnsent } from "@/hooks/use-unsent";
import { versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { BarCard } from "./bar-card";

/** The placement the builder chose, the up axis Kinemate guessed from the STEP file's design program, and the module's last switch when both were read, as in `LookApi`. */
export type SavedPlacement = { chosen: PlacementChoice; guess: Up; on?: string };

/**
 * How the machine stands, and a way to change it, which takes effect at once. In the window that
 * builds (`canSave`) each change is saved to `path` for everyone, and goes back when that fails.
 * Anyone else's lasts until they leave the page or build. When the builder saves a new placement
 * while you watch, it shows here too, unless you changed it yourself.
 */
export function usePlacement(path: string, { chosen: saved, guess, on }: SavedPlacement, canSave: boolean) {
  const [chosen, setChosen] = useState(saved);
  /** What the module's file holds, as far as this window knows: what came, or what this window saved. */
  const [kept, setKept] = useState(saved);
  /** Whether you changed it yourself while someone else builds. It stays yours until you leave the page or build. */
  const [yours, setYours] = useState(false);
  const own = useOwnSaves<PlacementChoice>(canSave, on);
  useNewSaved(saved, () => {
    if (own.isOld(saved)) return;
    // A save of this window's own still on its way stays too.
    if (!yours && same(chosen, kept)) setChosen(saved);
    setKept(saved);
  });
  if (own.switched) {
    setChosen(saved);
    setKept(saved);
  }
  /** How many saves are waiting or on their way. */
  const [saving, setSaving] = useState(0);
  if (yours && canSave) setYours(false);
  // Not saved, not on its way there and not only yours: it was refused, or you tried it before you built.
  if (!yours && saving === 0 && !same(chosen, kept)) setChosen(kept);
  /** The last save on its way: each save waits for the one before, so the file ends with the last change. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  useLandsBeforeVersion(() => sending.current);
  const unsent = useUnsent(path);
  async function change(made: PlacementChange) {
    const next = placedAfter(chosen, guess, made);
    setChosen(next);
    if (!canSave) {
      setYours(true);
      return void toast(t("model.placement.onlyYou"));
    }
    const placement = { ...next, format: 1 };
    const body = { window: windowId(), on, placement };
    unsent.holds(body);
    setSaving((count) => count + 1);
    sending.current = sending.current
      .then(() => {
        unsent.starts(body);
        return api.post(path, z.unknown(), body);
      })
      .then(
        () => {
          setKept(next);
          own.landed(kept, placement);
          // A version keeps the placement too, so the switch may now say something else.
          versionsChanged();
        },
        (failure: Error) => void toast.error(failure.message),
      )
      .finally(() => setSaving((count) => count - 1));
    await sending.current;
  }
  return { chosen, placed: placedBy(chosen, guess), change };
}

/** A side as an engineer writes it, such as "−Y", with a real minus sign. */
const sideText = (side: Side) => side.replace("-", "−").toUpperCase();

const ups = () => (["z", "y"] as const).map((value) => ({ value, label: t(`model.placement.axes.${value}`) }));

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
    else toast(t("model.placement.turnCamera"));
  };
  const sides = SIDES[placed.up].map((side) => ({ value: side, label: sideText(side) }));
  return (
    <BarCard label={t("model.placement.name")} icon={<Rotate3d size={16} />} open={open} onOpenChange={setOpen} className="w-fit min-w-76">
        <Question label={t("model.placement.up")} value={chosen.up ? undefined : t("model.placement.upFromFile")}>
          <Segmented size="sm" label={t("model.placement.upAxis")} value={placed.up} onChange={(up) => onChange({ up })} choices={ups()} className={EVEN} />
        </Question>
        <Line />
        <Question label={t("model.placement.front")} info={t("model.placement.frontAbout")}>
          <Segmented size="sm" label={t("model.placement.frontSide")} value={placed.front} onChange={(front) => onChange({ front })} choices={sides} className={EVEN} />
          <div className={TWO}>
            <Button variant="raised" size="sm" onClick={takeView}>
              <Eye />
              {t("model.placement.useView")}
            </Button>
            <Button variant="raised" size="sm" onClick={() => pick("front")}>
              <MousePointerClick />
              {t("model.placement.clickFace")}
            </Button>
          </div>
        </Question>
        <Line />
        <Question label={t("model.placement.floor")} info={t("model.placement.floorAbout")} value={placed.floor === undefined ? t("model.placement.lowest") : t("model.placement.floorAt", { height: placed.floor })}>
          <div className={TWO}>
            <Button variant="raised" size="sm" onClick={() => pick("floor")}>
              <MousePointerClick />
              {t("model.placement.clickFace")}
            </Button>
            <Button variant="raised" size="sm" disabled={placed.floor === undefined} onClick={() => onChange({ floor: undefined })}>
              <RotateCcw />
              {t("model.placement.lowest")}
            </Button>
          </div>
        </Question>
    </BarCard>
  );
}

/** Two buttons side by side, as wide as each other, filling the menu's width. */
const TWO = "flex flex-wrap gap-1.5 *:flex-1";

/** The thin line between two questions, as between the groups of a menu. */
const Line = () => <div aria-hidden className={separatorClass} />;

/** One question of the menu: its name, an "i" and the current answer on the right, and its controls under it, full width. */
function Question({ label, info, value, children }: { label: string; info?: string; value?: string; children: ReactNode }) {
  return (
    <div className="px-2 py-1.5">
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
