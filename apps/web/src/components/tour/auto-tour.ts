import { arriveFor, ownerOf, type PlayedMotion, type PlayedStep, SIDES, type Side, startOfCycle, type StepTime, type Timing, TOUR_GLIDE, TOUR_SECONDS, TOUR_SETTLE, TOUR_SHOTS_MAX, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourMove, type TourShot, type Up } from "@kinemate/schema";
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
/** The longest a shot of one step lasts: a belt that runs all cycle is shown for a while, and the tour goes on. */
const LONGEST_SHOT = 8;
/** The longest a shot stays on past its own length to wait for the next step, in seconds. A longer wait is long enough for a shot in between, with its glide. */
const LINGER = TOUR_SECONDS.least + TOUR_GLIDE;
/** The longest wait for the next step that shots in between fill, in seconds. A longer one ends the tour. */
const FILL = 25;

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
  for (const [owner, steps] of movers) {
    const when = steps.map(({ time }) => `${time.start.toFixed(3)}-${time.end.toFixed(3)}`).join();
    const first = together.get(when);
    if (first === undefined || rankOf(owner) < rankOf(first)) together.set(when, owner);
  }
  return [...together.values()].map((owner) => {
    const steps = movers.get(owner)!;
    return { owner, steps: steps.some(({ out }) => out) ? steps.filter(({ out }) => out) : steps };
  });
}

/** One shot as planned: the mover and step it shows, or the whole machine without them. `again` fills a wait with something already seen. */
type Planned = { owner?: string; shown?: Showable; seconds: number; again: boolean };
type Pacing = { cycle: number; pace: number; within: number };

const lengthOf = ({ time }: Showable) => seconds(Math.min(time.end - time.start + 2.5, LONGEST_SHOT));

/**
 * The shots between the first and the last, starting with `first`, whose step sets when the tour
 * starts, so it never waits. Then comes what the camera can film next: of the movers whose step it can
 * reach soon, the one that moves least often, as it gives the fewest chances. When the next step is
 * farther off, a mover seen before fills the wait, the one not seen for longest, or else the whole
 * machine. When it is so far off that nothing should fill the wait, the tour ends.
 */
function planFrom(first: Subject, subjects: readonly Subject[], { cycle, pace, within }: Pacing): Planned[] {
  const left = new Set(subjects);
  /** The movers seen, the one not seen for longest first, and the steps they were seen in. */
  const seen = new Set<Subject>();
  const used = new Set<string>();
  const plan: Planned[] = [];
  const began = first.steps[0]!.time.start - TOUR_SETTLE;
  /** When the camera can be at the next shot, in the cycle's seconds, counted on from loop to loop. */
  let ready = began;
  /** For each of `of`, the step not shown yet that the camera can reach first, and when it gets there. */
  const reach = (of: readonly Subject[]) =>
    of.flatMap((subject) => {
      const steps = subject.steps.filter(({ step }) => !used.has(step.id)).map((shown) => ({ subject, shown, arrive: arriveFor(shown.time, ready, cycle), lasts: lengthOf(shown) * pace }));
      return steps.length > 0 ? [steps.reduce((soonest, next) => (next.arrive < soonest.arrive ? next : soonest))] : [];
    });

  while (left.size > 0 && plan.length < TOUR_SHOTS_MAX - 2) {
    const ahead = reach(plan.length === 0 ? [first] : [...left]).sort((a, b) => a.arrive - b.arrive);
    const soon = ahead.filter(({ arrive }) => arrive - ready <= LINGER).sort((a, b) => a.subject.steps.length - b.subject.steps.length);
    let next = soon.at(0);
    if (!next) {
      const wait = ahead[0]!.arrive - ready;
      if (wait > FILL) break;
      const inTime = (end: number) => arriveFor(ahead[0]!.shown.time, end + TOUR_GLIDE, cycle) <= ahead[0]!.arrive + LINGER;
      next = reach([...seen].slice(0, -1)).find(({ arrive, lasts }) => arrive - ready <= LINGER && inTime(arrive + lasts));
      if (!next) {
        const lasts = Math.floor(wait - TOUR_GLIDE);
        if (ready + lasts - began > within) break;
        plan.push({ seconds: lasts, again: true });
        ready += lasts + TOUR_GLIDE;
        continue;
      }
    }
    const { subject, shown, arrive, lasts } = next;
    if (plan.length > 0 && arrive + lasts - began > within) break;
    plan.push({ owner: subject.owner, shown, seconds: lasts, again: !left.delete(subject) });
    seen.delete(subject);
    seen.add(subject);
    used.add(shown.step.id);
    ready = arrive + lasts + TOUR_GLIDE;
  }
  // What fills a wait leads to nothing at the end.
  return plan.slice(0, plan.findLastIndex(({ again }) => !again) + 1);
}

/**
 * The tour Kinemate makes from the motion, until the builder makes their own: the whole machine
 * first, then the belts and moving groups at work, then the whole cycle once more from farther back.
 * No shot stays much longer than it is meant to: see `planFrom`. A tour of a long cycle starts where it
 * can show the most, and leaves out what it would have to wait too long for. Each shot is named
 * after what it shows and says what its step does, and frames its step's parts. The camera looks from
 * the front corners in turn, a little above, and square to a belt, so its slide follows the belt. Each
 * shot lasts `pace` times its usual length, and the shots between the first and the last take `within`
 * seconds at most.
 */
export function autoTour(motion: Movers, { up, front }: { up: Up; front: Side }, { times, cycle }: Pick<Timing, "times" | "cycle">, name: string, { pace = 1, within = Number.POSITIVE_INFINITY }: { pace?: number; within?: number } = {}): TourShot[] {
  const corners = compass(up, front);
  const [frontLeft, frontRight, whole] = [corners[6]!, corners[8]!, corners[7]!];
  const sky = up === "z" ? 2 : 1;
  const words = wordsFor(motion, motion.steps);
  const movers = stepsOfMovers(motion, times);
  const subjects = subjectsOf(motion, movers);
  const newIn = (plan: readonly Planned[]) => plan.filter(({ again }) => !again).length;
  // The first that shows the most: from the start of the cycle, unless starting later shows more.
  const plan = subjects.map((first) => planFrom(first, subjects, { cycle, pace, within })).reduce((best, next) => (newIn(next) > newIn(best) ? next : best), []);
  // Only a mover's own shot is named `shot-…`, so no mover's name makes two shots the same.
  const shots = plan.map(({ owner, shown, seconds, again }, at): TourShot => {
    const corner = at % 2 === 0 ? frontRight : frontLeft;
    const mover = shown && (shown.step.do === "move" ? motion.groups : motion.belts).find(({ id }) => id === owner);
    if (!shown || !mover) return { id: `between-${at}`, title: fit(name, TOUR_TITLE_MAX), from: corner, move: "orbit", seconds };
    const kind = shown.step.do === "run" ? "belt" : "kind" in mover && mover.kind === "turn" ? "turn" : "slide";
    // A slide along the machine's up lifts: the camera cranes up with it.
    const lifts = kind === "slide" && "axis" in mover && Math.abs(mover.axis[sky]!) > Math.max(Math.abs(mover.axis[(sky + 1) % 3]!), Math.abs(mover.axis[(sky + 2) % 3]!));
    return {
      id: again ? `again-${at}` : fit(`shot-${owner}`, 40),
      title: fit(mover.name, TOUR_TITLE_MAX),
      words: fit(words.does(shown.step, shown.from).words, TOUR_WORDS_MAX),
      from: kind === "belt" && "direction" in mover ? squareTo(mover.direction, [corners[7]!, corners[3]!, corners[5]!], sky) : corner,
      move: lifts ? "crane" : MOVE_OF[kind],
      step: shown.step.id,
      seconds,
    };
  });
  return [
    { id: "whole", title: fit(name, TOUR_TITLE_MAX), words: shots.length ? `${movers.size} ${movers.size === 1 ? "thing moves" : "things move"} in one cycle of ${round(cycle)} s.` : "The whole machine.", from: frontLeft, move: "orbit", seconds: 6 * pace },
    ...shots,
    ...(shots.length ? [{ id: "cycle", title: "One full cycle", words: `It all comes round again every ${round(cycle)} s.`, from: whole, move: "pull" as const, seconds: seconds(Math.min(cycle, 10)) * pace }] : []),
  ];
}
