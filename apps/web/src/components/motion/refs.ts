import { type ChosenRef, type ChosenShot, type ChosenStep, FIRST_CYCLE, type MotionFile } from "@kinemate/schema";

/** Something of the machine to point Kinora at, before it has its number: a part by its path, or a belt or moving group by its id. */
export type Thing = { path: string; words: string } | { mover: string; words: string };
/** What the stage asks the chat about: a step or a shot of the tour chosen on the timeline, or a thing of the machine. */
export type Asked = ChosenStep | ChosenShot | Thing;
/** What a message is about, as its chips show it: steps, shots, and things with their numbers. */
export type Chosen = ChosenStep | ChosenShot | ChosenRef;

export const isRef = (chip: Chosen): chip is ChosenRef => "n" in chip;
export const isShot = (chip: Asked | Chosen): chip is ChosenShot => "shot" in chip;
export const isThing = (asked: Asked): asked is Thing => "path" in asked || "mover" in asked;

/** What names a thing, whatever its number or words: the same part or group has the same key. */
export const thingKey = (thing: { path: string } | { mover: string }) => ("path" in thing ? `part:${thing.path}` : `mover:${thing.mover}`);
/** A chip's key among the chips of one message. */
export const chosenKey = (chip: Asked | Chosen) => (isThing(chip) ? thingKey(chip) : isShot(chip) ? `shot:${chip.shot}` : `step:${chip.id}`);

/** The steps, the shots and the numbered things among chips, as a message sends them. */
export const splitChosen = (chips: readonly Chosen[]) => ({ steps: chips.filter((chip): chip is ChosenStep => !isRef(chip) && !isShot(chip)), shots: chips.filter(isShot), refs: chips.filter(isRef) });

/** The things a chat points at so far, each once, by number. */
export function refsOf(turns: readonly { refs?: readonly ChosenRef[] }[]): ChosenRef[] {
  const byNumber = new Map(turns.flatMap((turn) => turn.refs ?? []).map((ref) => [ref.n, ref]));
  return [...byNumber.values()].sort((one, other) => one.n - other.n);
}

/**
 * The number `thing` gets: the one it has in the chat or among the chips already, so the same thing
 * keeps its number for the whole chat, or else the next free one.
 */
export function numberFor(thing: Thing, taken: readonly ChosenRef[]): number {
  const key = thingKey(thing);
  return taken.find((ref) => thingKey(ref) === key)?.n ?? Math.max(0, ...taken.map((ref) => ref.n)) + 1;
}

/**
 * Chips that wait to be sent, numbered again for the chat they will go to, and your words with each
 * "@number" changed along. For when the chat under them changed, such as after New chat: a number
 * given while another chat showed may be taken there by something else.
 */
export function settle(chips: readonly Chosen[], chat: readonly ChosenRef[], draft: string): { chips: Chosen[]; draft: string } {
  const taken = [...chat];
  const renamed = new Map<number, number>();
  const settled = chips.map((chip) => {
    if (!isRef(chip)) return chip;
    const n = numberFor(chip, taken);
    const ref = { ...chip, n };
    taken.push(ref);
    if (n !== chip.n) renamed.set(chip.n, n);
    return ref;
  });
  return { chips: settled, draft: renamed.size === 0 ? draft : draft.replace(MENTION, (written, n: string) => (renamed.has(Number(n)) ? `@${renamed.get(Number(n))}` : written)) };
}

/** What a message was about: the steps, the shots and the things it was sent with. */
type About = { steps?: readonly ChosenStep[]; shots?: readonly ChosenShot[]; refs?: readonly ChosenRef[] };

/**
 * What a message of the chat is about in the open cycle of a module with several (`open`). The steps and the shots of
 * another cycle stay behind: in a copied cycle other steps have the same ids.
 */
export const aboutIn = (open: string | undefined, { cycle = FIRST_CYCLE, steps, shots, refs }: About & { cycle?: string }): About => (open === undefined || cycle === open ? { steps, shots, refs } : { refs });

/**
 * What a message you edit is about: the steps, the shots and the things it was sent with, and each other thing
 * your new words name, also one that came later in the `chat` and whose message goes. All keep their numbers.
 * `earlier` are the things of the messages before it, which stay.
 */
export function chosenAgain({ steps = [], shots = [], refs = [] }: About, words: string, chat: readonly ChosenRef[], earlier: readonly ChosenRef[]): Chosen[] {
  const known = new Set([...earlier, ...refs].map((ref) => ref.n));
  const named = new Set([...words.matchAll(MENTION)].map(([, n]) => Number(n)));
  return [...steps, ...shots, ...refs, ...chat.filter((ref) => named.has(ref.n) && !known.has(ref.n))];
}

/**
 * A message that couldn't be sent, together with what you wrote since: the message first, then your new words on
 * their own line. Each thing is there once, and a new one whose number the message has too gets the next.
 */
export function withSince(message: { chips: readonly Chosen[]; draft: string }, since: { chips: readonly Chosen[]; draft: string }, chat: readonly ChosenRef[]): { chips: Chosen[]; draft: string } {
  const { chips, draft } = settle(since.chips, [...chat, ...message.chips.filter(isRef)], since.draft);
  const keys = new Set(message.chips.map(chosenKey));
  return { chips: [...message.chips, ...chips.filter((chip) => !keys.has(chosenKey(chip)))], draft: [message.draft, draft].filter((words) => words.trim()).join("\n") };
}

/** A number written in words, such as "@2". */
export const MENTION = /@(\d{1,2})(?!\d)/g;

/** Single-pass early-exit match over `named`: collects at most `limit` prefix matches and `limit` substring matches. */
export function topMatches<Named extends { name: string }>(named: readonly Named[], asked: string, limit: number): Named[] {
  if (limit <= 0) return [];
  const starts: Named[] = [];
  const contains: Named[] = [];
  for (const one of named) {
    const lower = one.name.toLowerCase();
    if (lower.startsWith(asked)) {
      starts.push(one);
      if (starts.length >= limit) return starts;
    } else if (contains.length < limit && lower.includes(asked)) {
      contains.push(one);
    }
  }
  return starts.length === 0 ? contains.slice(0, limit) : [...starts, ...contains].slice(0, limit);
}

/** The paths of the parts a numbered thing stands for: the part itself, or the parts of its belt or group. */
export function pathsOf(ref: { path: string } | { mover: string }, motion: Pick<MotionFile, "belts" | "groups"> | null | undefined): readonly string[] {
  if ("path" in ref) return [ref.path];
  return (motion && [...motion.belts, ...motion.groups].find((mover) => mover.id === ref.mover)?.parts) ?? [];
}
