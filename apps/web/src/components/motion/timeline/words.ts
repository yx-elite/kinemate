import { AWAY, carriedThings, GROUND, ownerOf, type PlayedBelt, type PlayedGroup, type Start } from "@kinemate/schema";

/** A step as the words need it: a draft's step and a motion file's step alike. */
type Said = { id: string; start: Start } & ({ do: "move"; group: string; to: number } | { do: "run"; belt: string; to?: string } | { do: "pass"; thing: string; to: string; at?: string });

/** A number with at most one decimal, such as "0.5" or "1,200". */
export const round = (value: number) => (Math.round(value * 10) / 10).toLocaleString("en");

/** What the steps' words need: every belt and group by its id. */
export function wordsFor(found: { belts: readonly PlayedBelt[]; groups: readonly PlayedGroup[] }, steps: readonly Said[]) {
  const things = new Map<string, PlayedBelt | PlayedGroup>([...found.belts, ...found.groups].map((thing) => [thing.id, thing]));
  /** The copies of carried things, which the drawing doesn't show, by id: their names. */
  const copies = new Map(carriedThings(found.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.name] as const])));
  const byId = new Map(steps.map((step) => [step.id, step]));
  const nameOf = (id: string) => things.get(id)?.name ?? copies.get(id) ?? id;
  /** A holder of a carried thing by name: a belt or a group, the ground, or away. */
  const holderOf = (id: string) => (id === GROUND ? "the ground" : id === AWAY ? "away" : nameOf(id));
  const kindOf = (id: string) => {
    const thing = things.get(id);
    return thing && "kind" in thing ? thing.kind : copies.has(id) ? "carried" : undefined;
  };
  /** How a thing changes hands, after its name: it goes onto another carried thing, such as its pallet, or passes to a belt, slide or turn. */
  const passTo = (to: string) => (kindOf(to) === "carried" ? `goes onto ${nameOf(to)}` : `passes to ${nameOf(to)}`);
  /** A pass in words: who takes the thing, or that it leaves, comes in or is set down. */
  const pass = (step: Extract<Said, { do: "pass" }>) => {
    const thing = nameOf(step.thing);
    if (step.to === AWAY) return `${thing} leaves`;
    return `${thing} ${step.to === GROUND ? "is set down" : passTo(step.to)}${step.at ? ` at ${step.at}` : ""}`;
  };
  /** The unit a group moves in: mm for a slide, ° for a turn. */
  const unitOf = (id: string) => (kindOf(id) === "turn" ? "°" : " mm");
  return {
    /** What a step does, such as "Pop-up to 100 mm" or "Top belt runs to Lift". */
    what: (step: Said) => (step.do === "move" ? `${nameOf(step.group)} to ${round(step.to)}${unitOf(step.group)}` : step.do === "pass" ? pass(step) : `${nameOf(step.belt)} runs${step.to ? ` to ${step.to}` : ""}`),
    /**
     * A step's own short label on its bar: where it goes, or that it runs. A slide shows which way
     * from where it stood (`from`): ↑ out, ↓ back, such as "↑25".
     */
    label: (step: Said, from?: number) => {
      if (step.do === "run") return step.to ? `to ${step.to}` : "runs";
      if (step.do === "pass") return step.to === AWAY ? "leaves" : `→ ${holderOf(step.to)}`;
      if (kindOf(step.group) === "turn") return `${round(step.to)}°`;
      const way = from === undefined || from === step.to ? "" : step.to > from ? "↑" : "↓";
      return way ? `${way}${round(step.to)}` : `${round(step.to)} mm`;
    },
    /**
     * What a step does and which way, from where its group stood before it (`from`): "Extends 0 →
     * 25 mm", "Retracts 25 → 0 mm", "Turns 0° → 90°", "Runs forward to Station 1" or "Passes to
     * Pop-up".
     */
    does: (step: Said, from: number) => {
      if (step.do === "pass") {
        // On its own card the thing is the title, so the words start with what happens to it.
        if (step.to === AWAY) return "Leaves the machine";
        const to = passTo(step.to);
        return `${step.to === GROUND ? "Is set down" : `${to[0].toUpperCase()}${to.slice(1)}`}${step.at ? ` at ${step.at}` : ""}`;
      }
      if (step.do === "run") return `Runs forward${step.to ? ` to ${step.to}` : ""}`;
      if (kindOf(step.group) === "turn") return `Turns ${round(from)}° → ${round(step.to)}°`;
      if (step.to === from) return `Stays at ${round(step.to)} mm`;
      return `${step.to > from ? "Extends" : "Retracts"} ${round(from)} → ${round(step.to)} mm`;
    },
    /** When a step starts, such as "first", "after Pop-up, wait 0.5 s" or "with Top belt". */
    start: (step: Said) => {
      const { start } = step;
      if ("first" in start) return `first${start.wait ? `, wait ${round(start.wait)}\u00a0s` : ""}`;
      const other = byId.get("after" in start ? start.after : start.with);
      const name = other ? nameOf(ownerOf(other)) : "after" in start ? start.after : start.with;
      return `${"after" in start ? "after" : "with"} ${name}${start.wait ? `, wait ${round(start.wait)}\u00a0s` : ""}`;
    },
    nameOf,
    holderOf,
  };
}
