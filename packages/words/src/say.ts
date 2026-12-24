import type { Key, ValuesFor } from "./keys.ts";

/**
 * A text that isn't written yet: its key and what fills its blanks, or words from elsewhere that stay as
 * they are, or several texts said one after the other. It is for what has two readers, a person and
 * Kinora or a log: `told` writes it in the person's language, and `inEnglish` for the other. A blank can
 * hold such a text too.
 */
export type Said = { readonly key: Key; readonly values?: { readonly [blank: string]: string | number | Said } } | { readonly asIs: string } | readonly Said[];

type OrSaid<Values extends unknown[]> = { [At in keyof Values]: { [Blank in keyof Values[At]]: Values[At][Blank] | (Blank extends "count" ? never : Said) } };

/** A text by its key, to be written later. Its blanks are checked as `t` checks them. */
export const say = <K extends Key>(key: K, ...[values]: OrSaid<ValuesFor<K>>): Said => (values ? { key, values: values as { [blank: string]: string | number | Said } } : { key });

/** Words from outside Kinemate, such as what another program answered. */
export const asIs = (words: string): Said => ({ asIs: words });
