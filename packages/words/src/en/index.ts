import { ai } from "./ai.ts";
import { errors } from "./errors.ts";
import { jobs } from "./jobs.ts";
import { motion } from "./motion.ts";
import { names } from "./names.ts";
import { places } from "./places.ts";
import { settings } from "./settings.ts";
import { speech } from "./speech.ts";

/**
 * Every text on screen, in simple English: the language all others are made from. A key says where a
 * text stands, never what it says, so the English can change and the translations stay. `{{name}}` is a
 * blank the code fills in, and `{{agent}}` is Kinora's name. A text with a count has two forms,
 * `parts_one` and `parts_other`. A comment above a text is for the translator.
 */
export const en = { ai, errors, jobs, motion, names, places, settings, speech } as const;
