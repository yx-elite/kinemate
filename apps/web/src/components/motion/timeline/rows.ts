import { along, type MotionFile, type MotionStep, startOfCycle, type StepTime } from "@kinemate/schema";
import type { Section } from "./layout";
import type { Phase } from "./use-player";

/** The colours rows take in turn. Each is a token of the design system, `--km-row-violet` and so on, set by `data-hue`. */
const HUES = ["violet", "teal", "coral", "blue", "pink", "cyan"] as const;
export type Hue = (typeof HUES)[number] | "grey";

/**
 * Each row's colour, by its id. The rows that move take the hues in turn, in the order the motion file
 * lists them, so a row keeps its colour when a step's time changes and the rows trade places. What is
 * carried is grey, as it never moves by itself, and a pulley that turns with a belt wears its belt's.
 */
export function huesOf(sections: readonly Section[], motion: Pick<MotionFile, "belts" | "groups">): Map<string, Hue> {
  const order = new Map([...motion.belts, ...motion.groups].map((thing, at) => [thing.id, at]));
  const hues = new Map<string, Hue>();
  let next = 0;
  for (const { rows } of sections) {
    for (const row of [...rows].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))) {
      if (row.kind === "carried") hues.set(row.id, "grey");
      else if (row.follows === undefined) hues.set(row.id, HUES[next++ % HUES.length]);
    }
  }
  for (const { rows } of sections) for (const row of rows) if (row.follows !== undefined) hues.set(row.id, hues.get(row.follows) ?? "grey");
  return hues;
}

/**
 * Where the steps of a row are at the playhead, one sign a step: "2" done, "1" runs now, "0" still to
 * come. A row draws again only when its own signs change.
 */
export const signsOf = (steps: readonly { id: string }[], phase: Phase) => steps.map((step) => (phase.done.has(step.id) ? "2" : phase.running.has(step.id) ? "1" : "0")).join("");

/** One time round of a section that does the same over and over: its number, from when to when, its steps, and what sets it apart. */
export type Round = { n: number; start: number; end: number; steps: readonly string[]; name?: string };

/** How many steps the same round must have, how often it must come, and how much of the section it must cover, to be called rounds. */
const ROUND = { steps: 4, times: 3, share: 0.6 };

/**
 * The rounds of a section, such as an arm that places one carton after another, read from the reasons
 * Kinora gave its steps: most reasons come back once every round, on the same row. A round starts at
 * the first of them, and the reason only it has names it: "Swing to L3 P1", among others that swing
 * to other places, makes "L3 P1". None when the section doesn't repeat itself, or you wrote its steps.
 */
export function roundsOf({ rows }: Section, times: ReadonlyMap<string, StepTime>): Round[] {
  const steps = rows.flatMap((row) => (row.kind === "belt" || row.kind === "carried" ? [] : row.steps.map((step) => ({ step, ...times.get(step.id)! })))).sort((a, b) => a.start - b.start);
  const starts = new Map<string, number[]>();
  const often = new Map<string, number>();
  for (const { step, start } of steps) {
    if (!step.why || step.do !== "move") continue;
    const key = `${step.group}|${step.why}`;
    starts.set(key, [...(starts.get(key) ?? []), start]);
    often.set(step.why, (often.get(step.why) ?? 0) + 1);
  }
  /** How many reasons come back this many times: the most common count is how many rounds there are. */
  const counts = new Map<number, number>();
  for (const { length } of starts.values()) if (length >= ROUND.times) counts.set(length, (counts.get(length) ?? 0) + 1);
  const [count, kinds] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [0, 0];
  if (kinds < ROUND.steps || count * kinds < ROUND.share * steps.length) return [];
  const first = [...starts.values()].filter((found) => found.length === count).sort((a, b) => a[0]! - b[0]!)[0]!;
  const rounds = first.map((start, at) => {
    const until = first[at + 1] ?? Infinity;
    const inside = steps.filter((found) => found.start >= start - 1e-6 && found.start < until - 1e-6);
    const own = inside.find(({ step }) => step.why && often.get(step.why) === 1)?.step.why;
    return { n: at + 1, start, end: Math.min(until, Math.max(...inside.map(({ end }) => end))), steps: inside.map(({ step }) => step.id), own: own && plain(own) };
  });
  const cut = sameStart(rounds.flatMap(({ own }) => own ?? []));
  return rounds.map(({ own, ...round }) => ({ ...round, ...(own && own.length > cut && { name: own.slice(cut) }) }));
}

/** How many letters all `words` start with, up to the end of a whole word. */
function sameStart(words: readonly string[]): number {
  if (words.length < 2) return 0;
  let at = 0;
  while (at < words[0]!.length && words.every((each) => each[at] === words[0]![at])) at++;
  return words[0]!.lastIndexOf(" ", at - 1) + 1;
}

/** A reason with no full stop at its end. */
export const plain = (why: string) => why.trim().replace(/[.。]$/, "");

/** How long a reason may be to stand on a step's bar. A longer one is a sentence to read on the step's card. */
const MOST_LETTERS = 28;
/** How long `words` are in Latin letters: a Chinese sign or mark is as wide as two. */
const lettersOf = (words: string) => words.length + (words.match(/[\p{Script=Han}，、；：（）]/gu)?.length ?? 0);

/** The moves a Chinese reason starts with, as "下降" in "下降抓取纸箱". Nothing stands between its words, so they are known by name. */
const CHINESE_MOVE = /^(?:伸出|缩回|上升|升起|抬起|托起|下降|降下|放下|转动|旋转|移动|转回|返回|推出|推送|夹紧|松开|抓取|打开|关闭|放行|等待)/;
/** The place a Chinese reason ends with, as "L3 P1" in "转到 L3 P1". "到位" only says that something has arrived, and "至少" how far at least. */
const CHINESE_PLACE = /^[^等，；]*?[转动移降升伸出缩回送运推放退][到至]\s*(?!位|少|之前|之后)([^，；]{2,})/;
/** A Chinese reason in short: where it goes, else the move it starts with, else its first clause that isn't about when, such as "托盘通过后，". */
function chineseBrief(why: string): string {
  const main = why.replace(/^[^，]*[后时]，\s*/, "");
  return CHINESE_PLACE.exec(main)?.[1] ?? CHINESE_MOVE.exec(main)?.[0] ?? main.replace(/[，；].*$/, "");
}

/**
 * What a step's bar may say, longest first, for the first one that fits it: why it moves when that is short, such as
 * "Swing to L3 P1", then its first words, such as "L3 P1" or "Down" for "Down to pick", then where it goes (`label`).
 */
export function barWords(step: Pick<MotionStep, "why">, label: string): string[] {
  const why = step.why && plain(step.why);
  if (!why) return [label];
  const isShort = (words: string) => lettersOf(words) <= MOST_LETTERS;
  const place = /^\S+ to ([A-Z0-9].*)$/.exec(why)?.[1];
  const brief = place ?? why.replace(/\s+(to|into|onto|under|from|one|out of|and|with|until|for)\s.*$/i, "");
  // Chinese has none of these words. A long sentence of it still gives its short form.
  const words = brief === why && /\p{Script=Han}/u.test(why) ? [why, chineseBrief(why)] : isShort(why) ? [why, brief] : [];
  return [...new Set([...words.filter(isShort), label])];
}

/** Where each slide's or turn's step starts from, by the step's id: where the step before it left its group. */
export function startsFrom({ groups, steps }: Pick<MotionFile, "groups" | "steps">, times: ReadonlyMap<string, StepTime>): Map<string, number> {
  const stands = new Map(groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, startOfCycle(group)] as const])));
  const froms = new Map<string, number>();
  for (const step of [...steps].sort((a, b) => times.get(a.id)!.start - times.get(b.id)!.start)) {
    if (step.do !== "move") continue;
    froms.set(step.id, stands.get(step.group) ?? 0);
    stands.set(step.group, step.to);
  }
  return froms;
}

/** Where a slide or turn stands at `seconds`, in its own unit, moving as its steps' profiles say: `steps` are its own, by start, and `rests` is where it stands with none. */
export function standsNow(steps: readonly MotionStep[], times: ReadonlyMap<string, StepTime>, froms: ReadonlyMap<string, number>, rests: number, seconds: number): number {
  const at = steps.findLastIndex((step) => times.get(step.id)!.start <= seconds);
  const step = steps[Math.max(0, at)];
  if (step?.do !== "move") return rests;
  const { start, end } = times.get(step.id)!;
  const from = froms.get(step.id) ?? rests;
  return seconds <= start ? from : from + (step.to - from) * along((seconds - start) / (end - start), step.profile);
}
