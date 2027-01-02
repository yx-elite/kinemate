import { entriesOf, entryOf, type EntryOf } from "./catalogue.ts";
import { down, portOf, round, type StockItem, up } from "./stock-shapes.ts";

// What screws into the air connections of a drive. The numbers come from the catalogue, and the drawing made from them is our own.

export type Fitting = EntryOf<"air_fitting">;
export type FittingForm = Fitting["form"];
export type Tubed = Extract<Fitting, { tube: number }>;
export const fittingOf = (id: unknown): Fitting | null => entryOf("air_fitting", id);
/** Every one of a form for a thread, the slimmest tube first. */
export const fittingsFor = (form: FittingForm, thread: string): Fitting[] => entriesOf("air_fitting").filter((one) => one.form === form && one.thread === thread).sort((a, b) => tubeOf(a) - tubeOf(b));
export const tubeOf = (one: Fitting) => ("tube" in one ? one.tube : 0);
/** Its tube leaves square to its thread. */
export const turns = (one: Fitting): one is Extract<Fitting, { reach: number }> => "reach" in one;

const NAMES: Record<FittingForm, string> = { flow_control: "Flow control", elbow: "Push-in elbow", straight: "Push-in fitting", plug: "Plug", silencer: "Silencer" };
/** Its thread never touches the end of its hole, mm. */
const AIR = 0.5;

/** A fitting with its seal on z = 0 and its thread along -z. A tube goes in along +x, or from above where it is straight. */
export const airFitting: StockItem = {
  about: "What screws into an air connection: a flow control valve, a push-in fitting, a plug or a silencer",
  with: "entry: its id in the catalogue",
  ports: "seat (-z), top (+z), tube (where its tube goes in)",
  make(chosen) {
    const entry = fittingOf(chosen.text("entry"));
    if (!entry) throw new Error(`there is no air fitting "${chosen.text("entry")}" in the catalogue`);
    const { portDrill: drill, portDeep } = portOf(entry.thread, 0, 0);
    const { id, form, code, part, thread, deep, high, wide, maker, source } = entry;
    const inside = Math.min(deep, portDeep - AIR);
    const turned = turns(entry) ? entry : null;
    return {
      name: `${NAMES[form]} ${code}`,
      sizes: { entry: id, form, thread, drill, inside, high, wide, code: `${code} (${part})`, ...("tube" in entry && { tube: entry.tube, flats: entry.flats }), ...("key" in entry && entry.key && { key: entry.key }), ...(turned && { body: turned.body, axis: turned.axis, reach: turned.reach }) },
      blocks: [round(drill, -inside, 0), round(turned?.body ?? wide, 0, turned && form === "elbow" ? turned.axis : high), ...(turned ? [{ shape: "round" as const, at: [0, 0, turned.axis] as [number, number, number], axis: "+x" as const, length: turned.reach, d: wide }] : [])],
      ports: [down("seat", 0), up("top", high), ...("tube" in entry ? [turned ? { name: "tube", at: [turned.reach, 0, turned.axis] as [number, number, number], out: "+x" as const } : up("tube", high)] : [])],
      source,
      maker,
      by: "maker",
    };
  },
};
