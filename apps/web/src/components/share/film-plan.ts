import { type FilmSet, filmOf, paced, type PlayedMotion, type Timing, type TourShot, type VideoChoices } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { phaseAt } from "@/components/motion/timeline/layout";
import { autoTour } from "@/components/tour/auto-tour";
import { glassAt, momentOf, openingPass, type ShotFrame, shotViews } from "@/components/tour/tour-path";
import type { TourSet } from "@/components/tour/tour-set";

/** What a film shows at one moment. */
export type FilmMoment = {
  /** Where the cycle stands, in seconds. */
  playhead: number;
  /** Where the camera stands, or null where you left it. */
  pose: CameraPose | null;
  /** The parts the running steps draw see-through, and those the shot does. */
  glass: { step: readonly string[] | null; tour: readonly string[] | null };
  /** How dark the picture is, from 0 to 1, in a fade between two shots. */
  dark: number;
};

/** A film: how long it is, in seconds, and what it shows at each of them. The preview plays it, and the recorder draws it picture by picture, so both are the same film. */
export type FilmPlan = { seconds: number; at: (seconds: number) => FilmMoment };

/** How much longer each shot lasts. The machine always keeps its own speed. */
const SHOT_LENGTH: Record<VideoChoices["speed"], number> = { slow: 1.5, normal: 1, fast: 1 / 1.5 };

/** How long a film shows the moving things of a tour Kinemate made, in seconds at the normal speed: with its first and last shot it is about a minute, short enough to post. */
const MADE_WITHIN = 40;

/** The shots a film goes through at `speed`, on the tour's line: the builder's own, or those Kinemate makes from the motion. */
export function shotsOf({ playback: { motion, placement, name }, shots }: FilmSet, timing: Timing, speed: VideoChoices["speed"]): TourShot[] {
  const pace = SHOT_LENGTH[speed];
  return shots ? paced(shots, pace, timing) : autoTour(motion ?? { belts: [], groups: [], steps: [] }, placement, timing, name, { pace, within: MADE_WITHIN * pace });
}

/** How long a film of the tour `shots` is, in seconds. */
export const tourSeconds = (shots: readonly TourShot[], timing: Timing, skips: boolean) => filmOf(shots, timing, { skips }).length;

/** Says which parts the steps that run at a moment of the cycle draw see-through. */
function stepGlass(motion: PlayedMotion | null, { times }: Timing) {
  const steps = (motion?.steps ?? []).filter(({ glass }) => glass);
  return (playhead: number) => {
    const { running } = phaseAt(playhead, times);
    const seen = steps.filter(({ id }) => running.has(id)).flatMap(({ glass }) => glass!);
    return seen.length > 0 ? seen : null;
  };
}

/** The film of a camera that stands still while the cycle plays `cycles` times. */
export function stillFilm(motion: PlayedMotion | null, timing: Timing, cycles: number): FilmPlan {
  const stepGlassAt = stepGlass(motion, timing);
  return {
    seconds: timing.cycle * cycles,
    at(seconds) {
      const playhead = timing.cycle > 0 ? seconds % timing.cycle : 0;
      return { playhead, pose: null, glass: { step: stepGlassAt(playhead), tour: null }, dark: 0 };
    },
  };
}

/**
 * The film of the tour `shots`: the camera goes from shot to shot while the cycle plays. With `skips` it
 * leaves out what no shot shows, as on the Motion page; without, the whole cycle plays. It opens on the
 * first shot, with no way there. `calm` is for a preview for someone who asked for less motion: the
 * camera cuts from shot to shot. Null while no model shows.
 */
export function tourFilm({ framesOf, glassOf }: Pick<TourSet, "framesOf" | "glassOf">, motion: PlayedMotion | null, shots: readonly TourShot[], timing: Timing, { skips, calm = false }: { skips: boolean; calm?: boolean }): FilmPlan | null {
  const film = filmOf(shots, timing, { skips });
  const shown = film.shots.map(({ shot }) => shot);
  const frames: ShotFrame[] | null = framesOf(shown);
  if (!frames || shown.length === 0) return null;
  const pass = openingPass(film);
  const stepGlassAt = stepGlass(motion, timing);
  const seeThrough = new Map<number, readonly string[] | null>();
  const shotGlass = (at: number) => {
    if (!seeThrough.has(at)) seeThrough.set(at, glassOf(shown[at]!, () => shotViews(film, at, frames, timing, calm)));
    return seeThrough.get(at)!;
  };
  return {
    seconds: film.length,
    at(seconds) {
      const moment = momentOf(pass, seconds, frames, timing, calm);
      const { playhead, pose, dark } = moment;
      return { playhead, pose, dark, glass: { step: stepGlassAt(playhead), tour: glassAt(moment, shotGlass) } };
    },
  };
}

/** Draws see-through in `stage` what a moment says, and only when that changed since the last one told. The first one always counts: something may be see-through from before. */
export function createGlazier(stage: Pick<PreviewHandle, "setGlass">) {
  const shown: { step?: string; tour?: string } = {};
  return ({ glass }: Pick<FilmMoment, "glass">) => {
    for (const from of ["step", "tour"] as const) {
      const key = glass[from]?.join("\n") ?? "";
      if (key === shown[from]) continue;
      shown[from] = key;
      stage.setGlass(glass[from]?.length ? glass[from] : null, from);
    }
  };
}
