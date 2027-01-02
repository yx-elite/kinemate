import { ANY_MAKER, type Suppliers, SupplyKind } from "@kinemate/schema";
import { MAKER_FILES } from "./catalogue.ts";

// Whose bought parts a machine gets. Everything comes from the data files of the catalogue: a file more there is a maker more here, in the
// menu, in the question and in what Kinora hears.

/** What Kinora calls each kind. */
const KINDS: Record<SupplyKind, string> = { air: "cylinders and fittings", profiles: "aluminium profiles" };
/** Makers an engineer may well name, with no data here yet. */
const NO_SHEET = ["SMC"];

/** The makers there is real data of, by kind, the one with the most parts first. */
export const SUPPLIES = Object.fromEntries(
  SupplyKind.options.map((kind) => [kind, MAKER_FILES.filter(({ supplies }) => supplies.includes(kind)).sort((a, b) => b.entries.length - a.entries.length).map(({ short }) => short)]),
) as Record<SupplyKind, string[]>;

const named = (text: string, maker: string) => new RegExp(`(?<![\\p{L}\\d])${maker.replace(/[^\p{L}\d ]/gu, "\\$&")}(?![\\p{L}\\d])`, "iu").test(text);

/** The kind to ask the engineer about before the first sketch, or nothing when they chose one or named a maker of it. */
export const askedKind = (said: string, chosen: Suppliers = {}): SupplyKind | null => (chosen.air === undefined && SUPPLIES.air.length > 0 && ![...SUPPLIES.air, ...NO_SHEET].some((maker) => named(said, maker)) ? "air" : null);

/** What the engineer answered, as the maker it names, or their own words. Nothing means no preference. */
export const makerIn = (kind: SupplyKind, answer: string | null) => (answer === null ? ANY_MAKER : (SUPPLIES[kind].find((maker) => named(answer, maker)) ?? answer.trim().slice(0, 60)));

/** What Kinora hears of the engineer's makers. One with no data here is said once, and never made up. */
export function makerWords(said: string, chosen: Suppliers = {}): string {
  const kinds = SupplyKind.options.filter((kind) => (chosen[kind] ?? ANY_MAKER) !== ANY_MAKER);
  const takes = kinds.filter((kind) => SUPPLIES[kind].includes(chosen[kind]!)).map((kind) => `Take ${KINDS[kind]} of ${chosen[kind]}.`);
  const lacks = new Set([...kinds.flatMap((kind) => (SUPPLIES[kind].includes(chosen[kind]!) ? [] : [chosen[kind]!])), ...NO_SHEET.filter((maker) => named(said, maker))]);
  const without = [...lacks].map((maker) => `There is no data sheet of ${maker} here: tell the engineer once, and take ${SupplyKind.options.map((kind) => `${SUPPLIES[kind][0]} (${KINDS[kind]})`).join(", ")} or a standard size.`);
  return [...takes, ...without].map((line) => `\n\n(${line})`).join("");
}
