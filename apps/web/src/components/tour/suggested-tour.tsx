"use client";

import type { SuggestedTour, TourShot } from "@kinemate/schema";
import { Check, Clapperboard, Play } from "lucide-react";
import { createContext, type ReactNode, use, useMemo, useState } from "react";
import { newId } from "@/components/model/views-card";
import { Button } from "@/components/ui/button";
import { AGENT } from "@/lib/agent";
import { MOVE_NAMES } from "./tour-card";

/**
 * The module's tour, for the chat: its shots now, whether they are the ones made from the motion, a
 * way to play shots, and `use` to keep shots as the tour (null for the made one), left out in a
 * window that doesn't build.
 */
export type TourHere = {
  shots: readonly TourShot[];
  made: boolean;
  play: (shots: readonly TourShot[], from: number) => void;
  use?: (shots: readonly TourShot[] | null) => void;
};
const TourContext = createContext<TourHere | null>(null);

/** Gives the chat under it the module's tour, so Kinora's suggested tour can be played and used. */
export function TourProvider({ value, children }: { value: TourHere; children: ReactNode }) {
  return <TourContext value={value}>{children}</TourContext>;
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
 * a click on a shot plays the tour from there without keeping it, and "Use tour" puts it in the Tour
 * card in place of the builder's. A tour used here shows Undo, which brings the one before back.
 */
export function SuggestedTourCard({ suggested }: { suggested: SuggestedTour }) {
  const here = use(TourContext);
  const shots = useMemo(() => suggested.map((shot, at) => ({ ...shot, id: `kinora-${at}` })), [suggested]);
  /** The tour before "Use tour", null for the one made from the motion, so Undo can bring it back. */
  const [before, setBefore] = useState<readonly TourShot[] | null>();
  if (!here) return null;
  const { use: keep } = here;
  const used = isUsed(here.shots, suggested);
  const take = () => {
    setBefore(here.made ? null : here.shots);
    keep?.(suggested.map((shot) => ({ ...shot, id: newId() })));
  };
  const undo = () => {
    keep?.(before ?? null);
    setBefore(undefined);
  };
  return (
    <section aria-label={`Tour ${AGENT} suggests`} className="pane my-1 overflow-hidden">
      <p className="flex h-9 items-center gap-2 border-b px-3 text-[13px] font-medium">
        <Clapperboard size={14} className="text-muted-foreground" />
        Suggested tour
        {keep &&
          (used ? (
            <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <Check size={13} aria-hidden />
              In use
              {before !== undefined && (
                <Button variant="link" size="sm" className="-mr-2.5" aria-label="Bring the tour before back" onClick={undo}>
                  Undo
                </Button>
              )}
            </span>
          ) : (
            <Button variant="link" size="sm" className="-mr-2.5 ml-auto" onClick={take}>
              Use tour
            </Button>
          ))}
      </p>
      <ol className="flex flex-col p-1">
        {shots.map((shot, at) => (
          <li key={shot.id} className="flex h-9 items-center">
            <Button
              variant="quiet"
              size="sm"
              title={shot.words ? `${shot.title}: ${shot.words}` : `Play from “${shot.title}”`}
              aria-label={`Play from “${shot.title}”`}
              className="min-w-0 flex-1 justify-start gap-2 pl-1.5"
              onClick={() => here.play(shots, at)}
            >
              <Play size={14} className="text-muted-foreground" />
              <span className="truncate text-foreground">{shot.title}</span>
              <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{`${MOVE_NAMES[shot.move]} · ${shot.seconds} s`}</span>
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
