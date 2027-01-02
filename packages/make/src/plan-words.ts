import type { MakePlan, PlanPart } from "@kinemate/schema";
import type { Problem } from "./resolve.ts";

// What the words of a plan give away that its numbers don't: a part that is no part of the machine, and a unit in the wrong place.

const NAMED = /(^|[^a-z])(probe|dummy|helper|placeholder|temp|tmp|temporary|scratch|test ?part)([^a-z]|$)/;
const SAID = /\b(only|just) (used |here |there )?to (read|find|measure|check|see|learn|get)\b|\b(removed|taken away|deleted) (later|afterwards|again)\b|\b(remove|delete) (it |this )?(later|afterwards)\b/;

/** Parts that only help to plan, such as one that finds out where a hole is. They are no parts of the machine. */
export const helperParts = (plan: { parts?: unknown }): string[] =>
  (Array.isArray(plan.parts) ? (plan.parts as Partial<PlanPart>[]) : []).flatMap(({ id = "", name = "", does = "" }) => ([id, name].some((words) => NAMED.test(String(words).toLowerCase().replaceAll("_", " "))) || SAID.test(String(does).toLowerCase()) ? [String(id)] : []));

/** A unit at the end of a label, after a comma or in brackets: a usual one, or anything with a "/" or a power. */
const UNIT_LAST = /[,(] ?(no unit|mm|deg|degrees|kg|N|Nm|bar|s|rpm|W|%|[^\s,()]*\/[^\s,()]*|[kgNm·]*m[²³⁴234])\)?$/;

/** Sizes whose unit stands in their label, or that count something in parts of one. */
export const sizeProblems = (plan: Pick<MakePlan, "sizes" | "derived">): Problem[] =>
  [...plan.sizes, ...plan.derived].flatMap((size) => [
    ...(UNIT_LAST.test(size.label) ? [{ about: size.name, text: `its label "${size.label}" holds a unit: that belongs in \`unit\`` }] : []),
    ...("value" in size && size.unit === "pcs" && !Number.isInteger(size.value) ? [{ about: size.name, text: `${size.value} pcs is no number of things: give it its own unit, or "none"` }] : []),
  ]);
