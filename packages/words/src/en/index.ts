import { settings } from "./settings.ts";

/**
 * Every text on screen, in simple English: the language all others are made from. A key says where a
 * text stands, never what it says, so the English can change and the translations stay. `{{name}}` is a
 * blank the code fills in. A text with a count has two forms, `parts_one` and `parts_other`. A comment
 * above a text is for the translator.
 */
export const en = { settings } as const;
