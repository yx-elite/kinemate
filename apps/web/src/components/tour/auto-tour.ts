import { arriveFor, onLine, ownerOf, type PlayedMotion, type PlayedStep, SIDES, type Side, startOfCycle, type StepTime, type Timing, TOUR_GLIDE, TOUR_SECONDS, TOUR_SHOTS_MAX, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourMove, type TourShot, type Up } from "@kinemate/schema";
import { t } from "@kinemate/words";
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

/** The sides a camera may look from, the ones where people stand first: the front corners and the front, the ends, the back, and the top. */
export function sidesFromFront(up: Up, front: Side): From[] {
  const all = compass(up, front);
  return [6, 8, 7, 3, 5, 0, 2, 1, 4].map((at) => all[at]!);
}

/** How each kind of mover is best filmed: a lift rises, so the camera cranes; a turn is circled; a belt is followed along. */
const MOVE_OF: Record<"slide" | "turn" | "belt", TourMove> = { slide: "push", turn: "orbit", belt: "slide" };

/** A shot's title or words cut to what the file allows. */
const fit = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const seconds = (value: number) => Math.min(TOUR_SECONDS.most, Math.max(TOUR_SECONDS.least, Math.round(value)));
/** The longest a shot of one step lasts, in seconds: a belt that runs all cycle is shown for a while, and the tour goes on. A machine with many movers gets shorter ones, so they all fit. */
const LONGEST_SHOTS = [8, 6, 5];
/** How long the shots between the first and the last take at most, in seconds: longer than this, nobody watches. */
const WITHIN = 80;
/** The longest a shot stays on past its own length to wait for the next step, in seconds. The cycle skips a longer wait. */
const LINGER = TOUR_SECONDS.least + TOUR_GLIDE;
/** How long a mover that moves often may wait for one that moves less, in seconds, as each plan of the tour tries it. */
const WAITS = [LINGER, LINGER / 2, 0];

/** Of `sides`, the first that looks most square to `way` across the floor, `upAxis` being up, so a slide along the camera's right follows a belt. */
function squareTo(way: readonly number[], sides: readonly From[], upAxis: number): From {
  const along = (side: From) => {
    const level = side.map((part, axis): number => (axis === upAxis ? 0 : part));
    return Math.abs(level.reduce((sum, part, axis) => sum + part * way[axis]!, 0)) / (Math.hypot(...level) * Math.hypot(...way) || 1);
  };
  return sides.reduce((best, side) => (along(side) < along(best) - 1e-6 ? side : best));
}

/** A step of a mover that a shot can show: when it runs, where the mover stood before it, and whether it goes out from there, as a lift going up. */
type Showable = { step: Exclude<PlayedStep, { do: "pass" }>; time: StepTime; from: number; out: boolean };
/** What a shot can show: a mover, and the steps it can be shown in. */
type Subject = { owner: string; steps: Showable[] };
type Movers = Pick<PlayedMotion, "belts" | "groups" | "steps">;

/** The steps of each mover, by its id, in the order they run. */
function stepsOfMovers({ groups, steps }: Movers, times: Timing["times"]): Map<string, Showable[]> {
  const stood = new Map<string, number>(groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, startOfCycle(group)] as const])));
  const found = new Map<string, Showable[]>();
  const timed = steps.flatMap((step) => {
    const time = times.get(step.id);
    return time && step.do !== "pass" ? [{ step, time }] : [];
  });
  for (const { step, time } of timed.sort((a, b) => a.time.start - b.time.start)) {
    const owner = ownerOf(step);
    const from = step.do === "move" ? (stood.get(owner) ?? 0) : 0;
    if (step.do === "move") stood.set(owner, step.to);
    found.set(owner, [...(found.get(owner) ?? []), { step, time, from, out: step.do === "run" || step.to > from }]);
  }
  return found;
}

/**
 * What the tour shows, in the order the cycle first moves it. Movers that always move at the same
 * times, such as a belt and its pulley or the four rods of a clamp, share one shot: it shows the belt,
 * else the first slide, else the first turn. A mover is shown in a step that goes out from where it
 * stood, or in any when none does.
 */
function subjectsOf(motion: Movers, movers: ReadonlyMap<string, Showable[]>): Subject[] {
  const rank = new Map([...motion.belts.map(({ id }) => id), ...motion.groups.filter(({ kind }) => kind === "slide").map(({ id }) => id)].map((id, at) => [id, at]));
  const rankOf = (owner: string) => rank.get(owner) ?? rank.size;
  const together = new Map<string, string>();
  const known = new Set([...motion.belts, ...motion.groups].map(({ id }) => id));
  for (const [owner, steps] of movers) {
    if (!known.has(owner)) continue;
    const when = steps.map(({ time }) => `${time.start.toFixed(3)}-${time.end.toFixed(3)}`).join();
    const first = together.get(when);
    if (first === undefined || rankOf(owner) < rankOf(first)) together.set(when, owner);
  }
  return [...together.values()].map((owner) => {
    const steps = movers.get(owner)!;
    return { owner, steps: steps.some(({ out }) => out) ? steps.filter(({ out }) => out) : steps };
  });
}

/** One shot as planned: the mover and the step it shows. */
type Planned = { owner: string; shown: Showable; seconds: number };
type Pacing = { cycle: number; pace: number; within: number; longest: number; soon: number };

/**
 * The shots between the first, which lasts `opening` seconds from the start of the cycle, and the last.
 * Next always comes the first step the camera can reach of a mover not seen yet. Of the ones it can
 * reach within `soon` seconds of that, the mover that moves least often goes first, as it gives the fewest
 * chances. A short wait is held by the shot before, and the cycle skips a longer one.
 */
function planOf(subjects: readonly Subject[], opening: number, { cycle, pace, within, longest, soon }: Pacing) {
  const left = new Set(subjects);
  const shots: Planned[] = [];
  /** How long the first shot lasts, and how long those after it take on screen. */
  let [first, film] = [opening, 0];
  /** When the camera can be at the next shot, in seconds counted on from loop to loop. */
  let ready = opening + TOUR_GLIDE;
  while (left.size > 0 && shots.length < TOUR_SHOTS_MAX - 2) {
    const ahead = [...left]
      .flatMap((subject) => subject.steps.map((shown) => ({ subject, shown, arrive: arriveFor(shown.time, ready, cycle) })))
      .sort((a, b) => a.arrive - b.arrive);
    const held = ahead[0]!.arrive - ready <= LINGER;
    const from = held ? ready : ahead[0]!.arrive;
    const { subject, shown, arrive } = ahead.filter(({ arrive }) => arrive - from <= soon || arrive === ahead[0]!.arrive).sort((a, b) => a.subject.steps.length - b.subject.steps.length)[0]!;
    const lasts = Math.round(seconds(Math.min(shown.time.end - shown.time.start + 2.5, longest)) * pace * 1000) / 1000;
    // To the thousandth, as the line keeps places.
    const wait = held ? Math.round((arrive - ready) * 1000) / 1000 : 0;
    film += wait + (held ? TOUR_GLIDE : 0) + lasts;
    if (shots.length > 0 && film > within) break;
    const before = shots.at(-1);
    if (before) before.seconds += wait;
    else first += wait;
    shots.push({ owner: subject.owner, shown, seconds: lasts });
    left.delete(subject);
    ready = arrive + lasts + TOUR_GLIDE;
  }
  return { first, shots, film, longest, cycles: Math.floor((ready - TOUR_GLIDE) / (cycle || 1)) };
}

/**
 * The tour Kinemate makes from the motion, until the builder makes their own: the whole machine
 * first, then the belts and moving groups at work, then the whole cycle once more from farther back.
 * It stands on the tour's line, and the cycle skips what no shot shows: see `planOf`. Each shot is named
 * after what it shows and says what its step does, and frames its step's parts. The camera looks from
 * the front corners in turn, a little above, and square to a belt, so its slide follows the belt. Each
 * shot lasts `pace` times its usual length, and the shots between the first and the last take `within`
 * seconds at most.
 */
export function autoTour(motion: Movers, { up, front }: { up: Up; front: Side }, timing: Pick<Timing, "times" | "cycle">, name: string, { pace = 1, within = WITHIN }: { pace?: number; within?: number } = {}): TourShot[] {
  const { times, cycle } = timing;
  const corners = compass(up, front);
  const [frontLeft, frontRight, whole] = [corners[6]!, corners[8]!, corners[7]!];
  const sky = up === "z" ? 2 : 1;
  const words = wordsFor(motion, motion.steps);
  const movers = stepsOfMovers(motion, times);
  const subjects = subjectsOf(motion, movers);
  // The one that shows the most, then with the longer shots, over fewer loops of the cycle, and then the shortest.
  const plan = LONGEST_SHOTS.flatMap((longest) => WAITS.map((soon) => planOf(subjects, 6 * pace, { cycle, pace, within, longest, soon }))).reduce((best, next) =>
    (next.shots.length - best.shots.length || next.longest - best.longest || best.cycles - next.cycles || best.film - next.film) > 0 ? next : best,
  );
  const idOf = (owner: string) => fit(`shot-${owner}`, 40);
  const shots = plan.shots.map(({ owner, shown, seconds }, at): TourShot => {
    const named = idOf(owner);
    // Two long names that start alike are cut to the same id: the second one gets its place in the tour too.
    const taken = plan.shots.slice(0, at).some((earlier) => idOf(earlier.owner) === named);
    const corner = at % 2 === 0 ? frontRight : frontLeft;
    const mover = (shown.step.do === "move" ? motion.groups : motion.belts).find(({ id }) => id === owner)!;
    const kind = shown.step.do === "run" ? "belt" : "kind" in mover && mover.kind === "turn" ? "turn" : "slide";
    // A slide along the machine's up lifts: the camera cranes up with it.
    const lifts = kind === "slide" && "axis" in mover && Math.abs(mover.axis[sky]!) > Math.max(Math.abs(mover.axis[(sky + 1) % 3]!), Math.abs(mover.axis[(sky + 2) % 3]!));
    return {
      id: taken ? `${fit(named, 36)}-${at + 1}` : named,
      title: fit(mover.name, TOUR_TITLE_MAX),
      words: fit(words.does(shown.step, shown.from), TOUR_WORDS_MAX),
      from: kind === "belt" && "direction" in mover ? squareTo(mover.direction, [corners[7]!, corners[3]!, corners[5]!], sky) : corner,
      move: lifts ? "crane" : MOVE_OF[kind],
      step: shown.step.id,
      seconds,
    };
  });
  const opening: TourShot = { id: "whole", title: fit(name, TOUR_TITLE_MAX), words: fit(shots.length ? t("tour.made.moves", { count: movers.size, cycle: round(cycle) }) : t("tour.made.still"), TOUR_WORDS_MAX), from: frontLeft, move: "orbit", seconds: plan.first, at: 0 };
  const closing: TourShot = { id: "cycle", title: fit(t("tour.made.cycle"), TOUR_TITLE_MAX), words: fit(t("tour.made.cycleWords", { cycle: round(cycle) }), TOUR_WORDS_MAX), from: whole, move: "pull", seconds: seconds(Math.min(cycle, 10)) * pace };
  return onLine([opening, ...shots, ...(shots.length ? [closing] : [])], timing);
}
