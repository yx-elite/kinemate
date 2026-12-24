import { type Key, t, type ValuesFor } from "@kinemate/words";
import { createElement, Fragment, type ReactElement } from "react";

type OrDrawn<Values extends unknown[]> = { [At in keyof Values]: { [Blank in keyof Values[At]]: Values[At][Blank] | (Blank extends "count" ? never : ReactElement) } };

/** Stands round the place of a drawn thing while its text is written. No text holds it. */
const MARK = "\u0000";

/**
 * A text by its key with things drawn in its blanks, such as a link, keys or a bold name. The text
 * stays one whole sentence, and each language puts them where they belong. For words alone, `t`.
 */
export function drawn<K extends Key>(key: K, ...[values]: OrDrawn<ValuesFor<K>>): ReactElement {
  const things: ReactElement[] = [];
  const filled = Object.entries(values ?? {}).map(([blank, value]) => [blank, typeof value === "object" ? `${MARK}${things.push(value as ReactElement) - 1}${MARK}` : value]);
  const pieces = (t as (key: Key, values: object) => string)(key, Object.fromEntries(filled)).split(MARK);
  return createElement(Fragment, null, ...pieces.map((piece, at) => (at % 2 === 0 ? piece : things[Number(piece)])));
}
