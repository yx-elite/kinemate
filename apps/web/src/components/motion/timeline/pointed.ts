import { useSyncExternalStore } from "react";
import { type ValueStore, valueStore } from "@/lib/value-store";

/** The step whose bar is under the pointer, and where that bar stands in the window. */
export type Pointed = { step: string; box: DOMRect };

/** Which bar the pointer is on, outside React: only the card and the lines that show it draw again, never the whole chart. */
export const pointedStore = () => valueStore<Pointed | null>(null, (one, other) => one?.step === other?.step);
export type PointedStore = ValueStore<Pointed | null>;

export const usePointed = (store: PointedStore) => useSyncExternalStore(store.watch, store.now, () => null);
