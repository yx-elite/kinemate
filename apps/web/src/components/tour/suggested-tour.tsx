"use client";

import type { MotionFile, SentLine, SuggestedTour, Tour, TourShot } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check, Clapperboard, Play } from "lucide-react";
import { createContext, type ReactNode, use, useMemo, useState } from "react";
import { newId } from "@/components/model/views-card";
import { Button } from "@/components/ui/button";
import { shotMove } from "./camera-moves";
import { numbersOf, type ShotNames } from "./shot-words";

/**
 * The module's tours, for the chat: `all` of them as they are kept, the id of the one that is `open`, and a
 * way to play shots from the one of an id, in a tour that hides some parts or none. `lineOf` gives a
 * tour's shots on the timeline, whoever made them, and `sent` the open one as it goes with a message to
 * Kinora. `add` keeps shots as a new tour and gives its id, and `remove` takes a tour away: both are left
 * out in a window that doesn't build.
 */
type TourHere = {
  all: readonly Tour[];
  open: string;
  lineOf: (tour: string) => readonly TourShot[];
  sent: () => SentLine;
  play: (shots: readonly TourShot[], first: string, hides: readonly string[] | undefined) => void;
  add?: (shots: readonly TourShot[]) => string | undefined;
  remove?: (tour: string) => void;
};
const TourContext = createContext<TourHere | null>(null);

/** Gives the chat under it the module's tours, so Kinora's suggested tour can be played and used. */
export function TourProvider({ value, children }: { value: TourHere; children: ReactNode }) {
  return <TourContext value={value}>{children}</TourContext>;
}

/** The module's tours, for the chat under a `TourProvider`. Null outside one. */
export const useTourHere = () => use(TourContext);

/** What names the shots of a change of Kinora's to the tour `tour`: their numbers on its line now, and what moves. */
export const useShotNames = (motion: MotionFile | null, tour: string): ShotNames => ({ numbers: numbersOf(useTourHere()?.lineOf(tour) ?? []), motion });

/** A shot's fields but its id, in one order, so two shots can be compared. */
const fieldsOf = (shot: object) =>
  JSON.stringify(
    Object.entries(shot)
      .filter(([key]) => key !== "id")
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Whether a tour's shots are those of `suggested`, in order, whatever their ids. */
const isUsed = ({ shots = [] }: Tour, suggested: SuggestedTour) =>
  shots.length === suggested.length && shots.every((shot, at) => fieldsOf(shot) === fieldsOf(suggested[at]!));

/**
 * The showcase tour Kinora suggests, under its `suggest_tour` row, drawn as the suggested views are:
 * a click on a shot plays the tour from there without keeping it, and "Use tour" adds it to the
 * module's tours. A tour used here shows Undo, which takes it away again.
 */
export function SuggestedTourCard({ suggested }: { suggested: SuggestedTour }) {
  const here = useTourHere();
  const shots = useMemo(() => suggested.map((shot, at) => ({ ...shot, id: `kinora-${at}` })), [suggested]);
  /** The tour "Use tour" added here, by its id, so Undo can take it away. */
  const [added, setAdded] = useState<string>();
  if (!here) return null;
  const { add, remove } = here;
  const used = here.all.find((tour) => isUsed(tour, suggested));
  return (
    <section aria-label={t("tour.suggested.label")} className="pane my-1 overflow-hidden">
      <p className="flex h-9 items-center gap-2 border-b px-3 text-[13px] font-medium">
        <Clapperboard size={14} className="text-muted-foreground" />
        {t("tour.suggested.title")}
        {add &&
          (used ? (
            <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <Check size={13} aria-hidden />
              {t("tour.suggested.used")}
              {used.id === added && here.all.length > 1 && (
                <Button variant="link" size="sm" className="-mr-2.5" aria-label={t("tour.suggested.undoLabel")} onClick={() => remove?.(added)}>
                  {t("common.undo")}
                </Button>
              )}
            </span>
          ) : (
            <Button variant="link" size="sm" className="-mr-2.5 ml-auto" onClick={() => setAdded(add(suggested.map((shot) => ({ ...shot, id: newId() }))))}>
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
              data-says={shot.words ? t("tour.suggested.shot", { title: shot.title, words: shot.words }) : t("tour.suggested.playFrom", { title: shot.title })}
              aria-label={t("tour.suggested.playFrom", { title: shot.title })}
              className="min-w-0 flex-1 justify-start gap-2 pl-1.5"
              onClick={() => here.play(shots, shot.id, used?.hides)}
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
