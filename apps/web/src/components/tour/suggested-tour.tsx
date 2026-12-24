"use client";

import type { MotionFile, SentLine, SuggestedTour, TourShot } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check, Clapperboard, Play } from "lucide-react";
import { createContext, type ReactNode, use, useMemo, useState } from "react";
import { newId } from "@/components/model/views-card";
import { Button } from "@/components/ui/button";
import { shotMove } from "./camera-moves";
import { numbersOf, type ShotNames } from "./shot-words";

/**
 * The module's tour, for the chat: the builder's own shots, if any, as they are kept, a way to play
 * shots from the one of an id, and `use` to keep shots as the tour (null for the one made from the
 * motion), left out in a window that doesn't build. `line` is the tour's shots on the timeline, whoever
 * made them, and `sent` gives it as it goes with a message to Kinora.
 */
export type TourHere = {
  own?: readonly TourShot[];
  line: readonly TourShot[];
  sent: () => SentLine | undefined;
  play: (shots: readonly TourShot[], first: string) => void;
  use?: (shots: readonly TourShot[] | null) => void;
};
const TourContext = createContext<TourHere | null>(null);

/** Gives the chat under it the module's tour, so Kinora's suggested tour can be played and used. */
export function TourProvider({ value, children }: { value: TourHere; children: ReactNode }) {
  return <TourContext value={value}>{children}</TourContext>;
}

/** The module's tour, for the chat under a `TourProvider`. Null outside one. */
export const useTourHere = () => use(TourContext);

const NO_SHOTS: readonly TourShot[] = [];
/** What names the shots of Kinora's changes: their numbers on the tour's line now, and what moves. */
export function useShotNames(motion: MotionFile | null): ShotNames {
  const line = useTourHere()?.line ?? NO_SHOTS;
  return useMemo(() => ({ numbers: numbersOf(line), motion }), [line, motion]);
}

/** A shot's fields but its id, in one order, so two shots can be compared. */
const fieldsOf = (shot: object) =>
  JSON.stringify(
    Object.entries(shot)
      .filter(([key]) => key !== "id")
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Whether the tour's shots are those of `suggested`, in order, whatever their ids. */
const isUsed = (shots: readonly TourShot[], suggested: SuggestedTour) =>
  shots.length === suggested.length && shots.every((shot, at) => fieldsOf(shot) === fieldsOf(suggested[at]!));

/**
 * The showcase tour Kinora suggests, under its `suggest_tour` row, drawn as the suggested views are:
 * a click on a shot plays the tour from there without keeping it, and "Use tour" puts it on the
 * timeline in place of the builder's. A tour used here shows Undo, which brings the one before back.
 */
export function SuggestedTourCard({ suggested }: { suggested: SuggestedTour }) {
  const here = useTourHere();
  const shots = useMemo(() => suggested.map((shot, at) => ({ ...shot, id: `kinora-${at}` })), [suggested]);
  /** The tour before "Use tour", null for the one made from the motion, so Undo can bring it back. */
  const [before, setBefore] = useState<readonly TourShot[] | null>();
  if (!here) return null;
  const { use: keep } = here;
  const used = isUsed(here.own ?? [], suggested);
  const take = () => {
    setBefore(here.own ?? null);
    keep?.(suggested.map((shot) => ({ ...shot, id: newId() })));
  };
  const undo = () => {
    keep?.(before ?? null);
    setBefore(undefined);
  };
  return (
    <section aria-label={t("tour.suggested.label")} className="pane my-1 overflow-hidden">
      <p className="flex h-9 items-center gap-2 border-b px-3 text-[13px] font-medium">
        <Clapperboard size={14} className="text-muted-foreground" />
        {t("tour.suggested.title")}
        {keep &&
          (used ? (
            <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <Check size={13} aria-hidden />
              {t("tour.suggested.used")}
              {before !== undefined && (
                <Button variant="link" size="sm" className="-mr-2.5" aria-label={t("tour.suggested.undoLabel")} onClick={undo}>
                  {t("common.undo")}
                </Button>
              )}
            </span>
          ) : (
            <Button variant="link" size="sm" className="-mr-2.5 ml-auto" onClick={take}>
              {t("tour.suggested.use")}
            </Button>
          ))}
      </p>
      <ol className="flex flex-col p-1">
        {shots.map((shot) => (
          <li key={shot.id} className="flex h-9 items-center">
            <Button
              variant="quiet"
              size="sm"
              title={shot.words ? t("tour.suggested.shot", { title: shot.title, words: shot.words }) : t("tour.suggested.playFrom", { title: shot.title })}
              aria-label={t("tour.suggested.playFrom", { title: shot.title })}
              className="min-w-0 flex-1 justify-start gap-2 pl-1.5"
              onClick={() => here.play(shots, shot.id)}
            >
              <Play size={14} className="text-muted-foreground" />
              <span className="truncate text-foreground">{shot.title}</span>
              <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{shotMove(shot)}</span>
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
