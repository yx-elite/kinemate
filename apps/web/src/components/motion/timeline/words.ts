import { AWAY, carriedThings, GROUND, ownerOf, type PlayedBelt, type PlayedGroup, type Start } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";

/** A step as the words need it: a draft's step and a motion file's step alike. */
type Said = { id: string; start: Start } & ({ do: "move"; group: string; to: number } | { do: "run"; belt: string; to?: string } | { do: "pass"; thing: string; to: string; at?: string });

/** A number with at most one decimal, such as "0.5" or "1,200". */
export const round = (value: number) => numberText(Math.round(value * 10) / 10, 1);

/** Two values in words, from one to the other, with as many decimals as it takes to tell them apart, so a small change never reads as none. */
export function apart<T>(from: T, to: T, words: (value: T, decimals: number) => string, decimals: number): { from: string; to: string } {
  const at = [0, 1, 2, 3].map((more) => decimals + more).find((some) => words(from, some) !== words(to, some)) ?? decimals;
  return { from: words(from, at), to: words(to, at) };
}

/** A number with all its `decimals`, such as "3.0", for one that changes in its place. */
export const fixed = (value: number, decimals: number) => numberText(Number(value.toFixed(decimals)), decimals, { minimumFractionDigits: decimals, useGrouping: false });

/** Stands for the number while the text round it is read. No text holds it. */
const MARK = "\u0000";
/** Writes a text with a `fixed` number in it many times a second, such as at the playhead: the text is read once, and then only its number is new. */
export function writer(text: (number: string) => string, decimals: number): (value: number) => string {
  const [before, after] = text(MARK).split(MARK);
  return (value) => `${before}${fixed(value, decimals)}${after}`;
}

/** What the steps' words need: every belt and group by its id. */
export function wordsFor(found: { belts: readonly PlayedBelt[]; groups: readonly PlayedGroup[] }, steps: readonly Said[]) {
  const things = new Map<string, PlayedBelt | PlayedGroup>([...found.belts, ...found.groups].map((thing) => [thing.id, thing]));
  /** The copies of carried things, which the drawing doesn't show, by id: their names. */
  const copies = new Map(carriedThings(found.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.name] as const])));
  const byId = new Map(steps.map((step) => [step.id, step]));
  const nameOf = (id: string) => things.get(id)?.name ?? copies.get(id) ?? id;
  /** A holder of a carried thing by name: a belt or a group, the ground, or away. */
  const holderOf = (id: string) => (id === GROUND ? t("motion.holder.ground") : id === AWAY ? t("motion.holder.away") : nameOf(id));
  const kindOf = (id: string) => {
    const thing = things.get(id);
    return thing && "kind" in thing ? thing.kind : copies.has(id) ? "carried" : undefined;
  };
  /** How a thing changes hands: it is set down, goes onto another carried thing, such as its pallet, or passes to a belt, slide or turn. */
  const passes = (to: string) => (to === GROUND ? "setDown" : kindOf(to) === "carried" ? "onto" : "passes");
  /** Whether a group turns, so its numbers are degrees and not mm. */
  const turns = (id: string) => kindOf(id) === "turn";
  /** What a step does, such as "Pop-up to 100 mm" or "Top belt runs to Lift". */
  const what = (step: Said) => {
    const name = nameOf(ownerOf(step));
    if (step.do === "move") return t(turns(step.group) ? "motion.step.turn" : "motion.step.slide", { name, to: round(step.to) });
    if (step.do === "run") return step.to ? t("motion.step.runsTo", { name, station: step.to }) : t("motion.step.runs", { name });
    if (step.to === AWAY) return t("motion.step.leaves", { name });
    const to = nameOf(step.to);
    return step.at ? t(`motion.step.${passes(step.to)}At`, { name, to, station: step.at }) : t(`motion.step.${passes(step.to)}`, { name, to });
  };
  return {
    what,
    /**
     * A step's own short label on its bar: where it goes, or that it runs. A slide shows which way
     * from where it stood (`from`): ↑ out, ↓ back, such as "↑25".
     */
    label: (step: Said, from?: number) => {
      if (step.do === "run") return step.to ? t("timeline.label.runsTo", { station: step.to }) : t("timeline.label.runs");
      if (step.do === "pass") return step.to === AWAY ? t("timeline.label.leaves") : `→ ${holderOf(step.to)}`;
      const value = round(step.to);
      if (turns(step.group)) return t("common.degrees", { value });
      const way = from === undefined || from === step.to ? "" : step.to > from ? "↑" : "↓";
      return way ? `${way}${value}` : t("common.mm", { value });
    },
    /**
     * What a step does and which way, from where its group stood before it (`from`): "Extends 0 →
     * 25 mm", "Retracts 25 → 0 mm", "Turns 0° → 90°", "Runs forward to Station 1" or "Passes to
     * Pop-up". On its own card the thing is the title, so the words start with what happens to it.
     */
    does: (step: Said, from: number) => {
      if (step.do === "run") return step.to ? t("timeline.does.runsTo", { station: step.to }) : t("timeline.does.runs");
      if (step.do === "pass") {
        if (step.to === AWAY) return t("timeline.does.leaves");
        const to = nameOf(step.to);
        return step.at ? t(`timeline.does.${passes(step.to)}At`, { to, station: step.at }) : t(`timeline.does.${passes(step.to)}`, { to });
      }
      const way = { from: round(from), to: round(step.to) };
      if (turns(step.group)) return t("timeline.does.turns", way);
      if (step.to === from) return t("timeline.does.staysAt", { at: way.to });
      return t(step.to > from ? "timeline.does.extends" : "timeline.does.retracts", way);
    },
    /**
     * When a step starts, such as "first", "after Pop-up, wait 0.5 s" or "with Top belt". With `whole`, the
     * other step is named by what it does, "after Pop-up to 100 mm", to tell two steps of one group apart.
     */
    start: (step: Said, whole = false) => {
      const { start } = step;
      const seconds = start.wait ? numberText(start.wait, 2) : undefined;
      if ("first" in start) return seconds === undefined ? t("timeline.start.first") : t("timeline.start.firstWait", { seconds });
      const [rule, id] = "after" in start ? (["after", start.after] as const) : (["with", start.with] as const);
      const other = byId.get(id);
      const name = !other ? id : whole ? what(other) : nameOf(ownerOf(other));
      return seconds === undefined ? t(`timeline.start.${rule}`, { name }) : t(`timeline.start.${rule}Wait`, { name, seconds });
    },
    nameOf,
    holderOf,
  };
}
