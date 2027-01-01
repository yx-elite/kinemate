"use client";

import { type Cycle, CYCLES_MAX, type CyclesChange, cyclesOf, timing } from "@kinemate/schema";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { copyCycleName, cycleName, newCycleName } from "@/lib/cycles";
import { without } from "@/lib/without";
import type { MotionState } from "./use-motion";

/** The cycle each module's Motion page showed last in this window, so its other pages don't lose it. */
const lastOpen = new Map<string, string>();

/**
 * Which cycle of the module `key` this window shows, as the address says it (`?cycle=`): a switch saves nothing, and
 * everyone may look at another one. Undefined for the main one.
 */
export function useOpenCycle(key: string): [string | undefined, (cycle: string) => void] {
  const asked = useSearchParams().get("cycle") ?? undefined;
  const [seen, setSeen] = useState(asked);
  const [open, setOpen] = useState(asked ?? lastOpen.get(key));
  if (seen !== asked) {
    setSeen(asked);
    if (asked !== undefined) setOpen(asked);
  }
  const choose = (cycle: string) => {
    setOpen(cycle);
    lastOpen.set(key, cycle);
    const address = new URL(window.location.href);
    address.searchParams.set("cycle", cycle);
    window.history.replaceState(null, "", address);
  };
  return [open, choose];
}

/** One cycle as the timeline names it, with how long it takes. */
export type NamedCycle = { id: string; name: string; seconds: number; steps: number };
/** The cycles of a module, and what you can do with them. */
export type Cycles = ReturnType<typeof useCycles>;

/** The cycles of `state`, the main one first, and the changes of the list: each is one step of undo. `choose` opens one. */
export function useCycles({ whole, open, changeList }: Pick<MotionState, "whole" | "open" | "changeList">, choose: (cycle: string) => void) {
  const list = useMemo(() => cyclesOf(whole ?? null), [whole]);
  const all: NamedCycle[] = useMemo(() => list.map((cycle, at) => ({ id: cycle.id, name: cycleName(cycle, at), seconds: timing(cycle.steps).cycle, steps: cycle.steps.length })), [list]);
  /** The cycle whose name you type now, such as a new one. */
  const [naming, setNaming] = useState<string | null>(null);

  /** Adds a cycle behind the others and opens it, with its name to type over. Every cycle keeps the name it shows from then on, wherever it stands. */
  const add = (cycle: Omit<Cycle, "id">): boolean => {
    const id = `c-${crypto.randomUUID().slice(0, 8)}`;
    const names = list.flatMap((one, at): CyclesChange[] => (one.name === undefined ? [{ change: "name", id: one.id, name: cycleName(one, at) }] : []));
    const added = changeList([...names, { change: "add", cycle: { ...cycle, id }, at: list.length }], id);
    if (added) setNaming(id);
    return added;
  };
  const place = (id: string, at: number) => list[at]?.id !== id && changeList([{ change: "place", id, at }]);
  return {
    all,
    open: all.find(({ id }) => id === open),
    choose,
    naming,
    setNaming,
    full: list.length >= CYCLES_MAX,
    /** A copy has the steps and the target of its cycle, and a tour made from its own motion. */
    addCopy: (of: string) => {
      const at = list.findIndex(({ id }) => id === of);
      // An accepted proposal and the questions of an update stay with the cycle they came to.
      return at >= 0 && add({ ...without(without(list[at]!, "fromProposal"), "toCheck"), name: copyCycleName(list, at) });
    },
    addEmpty: () => add({ name: newCycleName(list), steps: [] }),
    rename: (id: string, name: string) => changeList([{ change: "name", id, name }]),
    /** Puts a cycle at `at` in the list: the first one is the main one. */
    place,
    remove: (id: string) => changeList([{ change: "remove", id }]),
  };
}
