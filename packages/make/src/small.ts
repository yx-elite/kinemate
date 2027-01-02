import type { Part } from "./resolve.ts";
import { SCREWS } from "./stock-screws.ts";

/** Parts that only hold others together: the engineer sees them on the list, not in every picture. */
export const SMALL: ReadonlySet<string> = new Set([...SCREWS, "hex_nut", "flange_nut", "washer", "spring_washer", "dowel_pin", "locating_pin", "slot_nut", "hammer_bolt", "profile_fastener"]);
/** Whether `part` is one of them, as the worker says it of the same part in a STEP file, by its name. */
export const isSmall = (part: Pick<Part, "stock">) => SMALL.has(part.stock?.item ?? "");
/** The names of the parts that only sound like one of them, such as a "Spindle End Washer" that is turned for this machine. */
export const soundsSmall = (parts: readonly Pick<Part, "stock" | "name">[]): string[] => [...new Set(parts.flatMap((part) => (!isSmall(part) && /\b(screw|bolt|nut|washer|dowel|fastener)s?\b/i.test(part.name) ? [part.name] : [])))];
