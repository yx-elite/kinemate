import { type MotionFile, SIDES, type Side, type Timing, TOUR_SECONDS, TOUR_SHOTS_MAX, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourMove, type TourShot, type Up } from "@kinemate/schema";
import { round, wordsFor } from "../motion/timeline/words";

/** A direction in the drawing's axes, each part -1, 0 or 1, as a shot looks from it. */
export type From = TourShot["from"];

/** The drawing's axis `side` lies along, as a direction. */
export function alongSide(side: Side): From {
  const from: [-1 | 0 | 1, -1 | 0 | 1, -1 | 0 | 1] = [0, 0, 0];
  from["xyz".indexOf(side[1]!)] = side[0] === "+" ? 1 : -1;
  return from;
}

/** The sum of directions, each part kept to -1, 0 or 1. */
const plus = (...directions: From[]): From => [0, 1, 2].map((axis) => Math.sign(directions.reduce((sum, direction) => sum + direction[axis]!, 0))) as unknown as From;

/** The eight sides round the machine and the top, as a 3×3 compass seen from above: back row first, the top in the middle. Each looks from a little above, except the top. */
export function compass(up: Up, front: Side): From[] {
  const around = SIDES[up];
  const at = Math.max(0, around.indexOf(front));
  const [f, r, b, l] = [0, 1, 2, 3].map((turn) => alongSide(around[(at + turn) % 4]!));
  const sky = alongSide(up === "z" ? "+z" : "+y");
  const high = (direction: From) => plus(direction, sky);
  return [high(plus(b, l)), high(b), high(plus(b, r)), high(l), sky, high(r), high(plus(f, l)), high(f), high(plus(f, r))];
}

/** How each kind of mover is best filmed: a lift rises, so the camera cranes; a turn is circled; a belt is followed along. */
const MOVE_OF: Record<"slide" | "turn" | "belt", TourMove> = { slide: "push", turn: "orbit", belt: "slide" };

/** A shot's title or words cut to what the file allows. */
const fit = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const seconds = (value: number) => Math.min(TOUR_SECONDS.most, Math.max(TOUR_SECONDS.least, Math.round(value)));
/** The longest a shot of one step lasts: a belt that runs all cycle is shown for a while, and the tour goes on. */
const LONGEST_SHOT = 8;

/** Of `sides`, the first that looks most square to `way` across the floor, `upAxis` being up, so a slide along the camera's right follows a belt. */
function squareTo(way: readonly number[], sides: readonly From[], upAxis: number): From {
  const along = (side: From) => {
    const level = side.map((part, axis): number => (axis === upAxis ? 0 : part));
    return Math.abs(level.reduce((sum, part, axis) => sum + part * way[axis]!, 0)) / (Math.hypot(...level) * Math.hypot(...way) || 1);
  };
  return sides.reduce((best, side) => (along(side) < along(best) - 1e-6 ? side : best));
}

/**
 * The tour Kinemate makes from the motion, until the builder makes their own: the whole machine
 * first, then one shot of each belt and moving group, in the order the cycle first moves them, then
 * the whole cycle once more from farther back. Each shot is named after what it shows and says what
 * its step does, and frames its step's parts. The camera looks from the front corners in turn, a
 * little above, and square to a belt, so its slide follows the belt.
 */
export function autoTour(motion: Pick<MotionFile, "belts" | "groups" | "steps">, { up, front }: { up: Up; front: Side }, { times, cycle }: Pick<Timing, "times" | "cycle">, name: string): TourShot[] {
  const corners = compass(up, front);
  const [frontLeft, frontRight, whole] = [corners[6]!, corners[8]!, corners[7]!];
  const sky = up === "z" ? 2 : 1;
  const words = wordsFor(motion, motion.steps);
  const ordered = [...motion.steps].filter((step) => times.has(step.id)).sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start);
  /** Where each group stood before each of its moves, so a shot says "Extends 0 → 25 mm". */
  const stood = new Map<string, number>(motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group.startsAt ?? group.modelledAt] as const])));
  /** The step each mover is shown in: its first that goes out from where it stood, as a lift going up, else its first. */
  const shown = new Map<string, { step: Exclude<(typeof ordered)[number], { do: "pass" }>; from: number; out: boolean }>();
  for (const step of ordered) {
    if (step.do === "pass") continue;
    const owner = step.do === "move" ? step.group : step.belt;
    const from = step.do === "move" ? (stood.get(owner) ?? 0) : 0;
    if (step.do === "move") stood.set(owner, step.to);
    const out = step.do === "run" || step.to > from;
    const was = shown.get(owner);
    if (!was || (!was.out && out)) shown.set(owner, { step, from, out });
  }
  const firsts: TourShot[] = [];
  const picked = [...shown].sort(([, a], [, b]) => times.get(a.step.id)!.start - times.get(b.step.id)!.start).slice(0, TOUR_SHOTS_MAX - 2);
  for (const [owner, { step, from }] of picked) {
    const mover = step.do === "move" ? motion.groups.find((group) => group.id === owner) : motion.belts.find((belt) => belt.id === owner);
    if (!mover) continue;
    const kind = step.do === "run" ? "belt" : "kind" in mover && mover.kind === "turn" ? "turn" : "slide";
    // A slide along the machine's up lifts: the camera cranes up with it.
    const lifts = kind === "slide" && "axis" in mover && Math.abs(mover.axis[sky]!) > Math.max(Math.abs(mover.axis[(sky + 1) % 3]!), Math.abs(mover.axis[(sky + 2) % 3]!));
    const time = times.get(step.id)!;
    firsts.push({
      id: fit(`shot-${owner}`, 40),
      title: fit(mover.name, TOUR_TITLE_MAX),
      words: fit(words.does(step, from).words, TOUR_WORDS_MAX),
      from: kind === "belt" && "direction" in mover ? squareTo(mover.direction, [corners[7]!, corners[3]!, corners[5]!], sky) : firsts.length % 2 === 0 ? frontRight : frontLeft,
      move: lifts ? "crane" : MOVE_OF[kind],
      step: step.id,
      seconds: seconds(Math.min(time.end - time.start + 2.5, LONGEST_SHOT)),
    });
  }
  const movers = firsts.length;
  return [
    { id: "shot-whole", title: fit(name, TOUR_TITLE_MAX), words: movers ? `${movers} ${movers === 1 ? "thing moves" : "things move"} in one cycle of ${round(cycle)} s.` : "The whole machine.", from: frontLeft, move: "orbit", seconds: 6 },
    ...firsts,
    ...(movers ? [{ id: "shot-cycle", title: "One full cycle", words: `It all comes round again every ${round(cycle)} s.`, from: whole, move: "pull" as const, seconds: seconds(Math.min(cycle, 10)) }] : []),
  ];
}
