import type { Belt, Group, Start } from "@kinemate/schema";

/** A step as the words need it: a draft's step and a motion file's step alike. */
type Said = { id: string; start: Start } & ({ do: "move"; group: string; to: number } | { do: "run"; belt: string; to?: string });

/** A number with at most one decimal, such as "0.5" or "1,200". */
export const round = (value: number) => (Math.round(value * 10) / 10).toLocaleString("en");

/** How a message to Kinora about one step starts: the step, named by what it does and when. */
export const aboutStep = (step: string) => `About the step “${step}”: `;
/** The start of a message that names a step this way, so a newly named step takes its place. */
export const ABOUT_STEP = /^About the step “[^”]*”: /;

/** What the steps' words need: every belt and group by its id. */
export function wordsFor(found: { belts: readonly Belt[]; groups: readonly Group[] }, steps: readonly Said[]) {
  const things = new Map<string, Belt | Group>([...found.belts, ...found.groups].map((thing) => [thing.id, thing]));
  const byId = new Map(steps.map((step) => [step.id, step]));
  const nameOf = (id: string) => things.get(id)?.name ?? id;
  const ownerOf = (step: Said) => (step.do === "move" ? step.group : step.belt);
  const kindOf = (id: string) => {
    const thing = things.get(id);
    return thing && "kind" in thing ? thing.kind : undefined;
  };
  /** The unit a group moves in: mm for a slide, ° for a turn. */
  const unitOf = (id: string) => (kindOf(id) === "turn" ? "°" : " mm");
  return {
    /** What a step does, such as "Pop-up to 100 mm" or "Top belt runs to Lift". */
    what: (step: Said) => (step.do === "move" ? `${nameOf(step.group)} to ${round(step.to)}${unitOf(step.group)}` : `${nameOf(step.belt)} runs${step.to ? ` to ${step.to}` : ""}`),
    /**
     * A step's own short label on its bar: where it goes, or that it runs. A slide shows which way
     * from where it stood (`from`): ↑ out, ↓ back, such as "↑25".
     */
    label: (step: Said, from?: number) => {
      if (step.do === "run") return step.to ? `to ${step.to}` : "runs";
      if (kindOf(step.group) === "turn") return `${round(step.to)}°`;
      const way = from === undefined || from === step.to ? "" : step.to > from ? "↑" : "↓";
      return way ? `${way}${round(step.to)}` : `${round(step.to)} mm`;
    },
    /**
     * What a step does and which way, from where its group stood before it (`from`): "Extends 0 →
     * 25 mm", "Retracts 25 → 0 mm", "Turns 0° → 90°", or "Runs forward to Station 1". `way` picks
     * its arrow.
     */
    does: (step: Said, from: number): { words: string; way: "out" | "back" | "turn" | "turn-back" | "run" | "stay" } => {
      if (step.do === "run") return { words: `Runs forward${step.to ? ` to ${step.to}` : ""}`, way: "run" };
      if (kindOf(step.group) === "turn") return { words: `Turns ${round(from)}° → ${round(step.to)}°`, way: step.to < from ? "turn-back" : "turn" };
      if (step.to === from) return { words: `Stays at ${round(step.to)} mm`, way: "stay" };
      return step.to > from ? { words: `Extends ${round(from)} → ${round(step.to)} mm`, way: "out" } : { words: `Retracts ${round(from)} → ${round(step.to)} mm`, way: "back" };
    },
    /** When a step starts, such as "first", "after Pop-up, wait 0.5 s" or "with Top belt". */
    start: (step: Said) => {
      const { start } = step;
      if ("first" in start) return `first${start.wait ? `, wait ${round(start.wait)} s` : ""}`;
      const other = byId.get("after" in start ? start.after : start.with);
      const name = other ? nameOf(ownerOf(other)) : "after" in start ? start.after : start.with;
      return `${"after" in start ? "after" : "with"} ${name}${start.wait ? `, wait ${round(start.wait)} s` : ""}`;
    },
    nameOf,
  };
}
