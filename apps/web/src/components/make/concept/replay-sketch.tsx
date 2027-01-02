"use client";

import { frameOf, type Stand } from "@kinemate/make/concept";
import type { ConceptIdea } from "@kinemate/schema";
import { useMemo } from "react";
import type { Room } from "../talk-stage";
import { type Now, useNow } from "../use-now";
import { MovingLines, SketchLines } from "./sketch-lines";
import { useMechanism, type Worked } from "./use-mechanism";
import { useShowing } from "./use-stand";

/** How the machine works, moving: the first moment of the replay. `clock` is in seconds. */
export function ReplaySketch({ idea, clock, room }: { idea: ConceptIdea; clock: Now<number>; room: Room }) {
  const { worked } = useMechanism(idea, {});
  return worked && <Played worked={worked} clock={clock} room={room} />;
}

function Played({ worked, clock, room }: { worked: Worked; clock: Now<number>; room: Room }) {
  const alone = useAlone(worked, room);
  const at = useNow(clock);
  const { play, mechanism } = worked;
  return (
    <div style={alone.place} className="absolute">
      <SketchLines mechanism={mechanism} stand={play.at(play.seconds > 0 ? at % play.seconds : 0)} {...alone.size} />
    </div>
  );
}

/** The chosen idea, moving, until the first part of the layout is there. */
export function WaitingSketch({ idea, room }: { idea: ConceptIdea; room: Room }) {
  const { worked, stand, live } = useShowing(idea);
  return worked && stand && <Waiting worked={worked} stand={stand} live={live} room={room} />;
}

function Waiting({ worked, stand, live, room }: { worked: Worked; stand: Stand; live: Now<Stand | null> | null; room: Room }) {
  const alone = useAlone(worked, room);
  return (
    <div style={alone.place} className="absolute">
      <MovingLines live={live} mechanism={worked.mechanism} stand={stand} {...alone.size} />
    </div>
  );
}

/** Where a sketch stands alone in the free part of the stage, with nothing to pull. */
function useAlone({ mechanism, play }: Worked, room: Room) {
  const [width, height] = [Math.max(300, room.box!.width - room.covered.left - room.covered.right), room.box!.height - room.covered.top - room.covered.bottom];
  const frames = useMemo(() => frameOf(mechanism, play, { width, height }), [mechanism, play, width, height]);
  return { place: { left: room.covered.left, top: room.covered.top }, size: { frames, width, height } };
}
