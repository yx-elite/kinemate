import type { en } from "./en/index.ts";

type English = typeof en;

/** Every key of a group of texts, such as "settings.title". The forms of a count, `parts_one` and `parts_other`, are one key: "parts". */
type KeysOf<T> = { [K in keyof T & string]: T[K] extends string ? (K extends `${infer Base}_${"one" | "other"}` ? Base : K) : `${K}.${KeysOf<T[K]>}` }[keyof T & string];

/** The names of the blanks in a text: "count" in "{{count}} parts". */
type BlanksIn<Text> = Text extends `${string}{{${infer Name}}}${infer Rest}` ? Name | BlanksIn<Rest> : never;

/** The blanks of the text behind a key. A text with two forms always takes the count, which picks one, also when neither shows it. */
type BlanksOf<T, K extends string> = K extends `${infer Group}.${infer Rest}` ? (Group extends keyof T ? BlanksOf<T[Group], Rest> : never) : K extends keyof T ? BlanksIn<T[K]> : "count" | BlanksIn<T[`${K}_${"one" | "other"}` & keyof T]>;

/** The key of a text on screen. A key that doesn't exist is a type error. */
export type Key = KeysOf<English>;

/** What fills the blanks of a text. `{{agent}}` fills itself. A count is a number, because it also picks the form. */
export type Values<K extends Key> = { [Name in Exclude<BlanksOf<English, K>, "agent">]: Name extends "count" ? number : string | number };

/** The values `t` asks for: none for a text with no blanks. */
export type ValuesFor<K extends Key> = [keyof Values<K>] extends [never] ? [] : [values: Values<K>];
