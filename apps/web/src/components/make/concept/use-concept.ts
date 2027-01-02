"use client";

import type { Concept } from "@kinemate/schema";
import { useState } from "react";
import { useMechanism } from "./use-mechanism";
import { useStand } from "./use-stand";

/** The concept as the page shows it: which idea is open, with which sizes, and how it stands. `onSizes` keeps sizes, and without it they are only for you to play with. */
export function useConcept(concept: Concept | null, chosen: string | null, running: boolean, onSizes?: (id: string, sizes: Record<string, number>) => void) {
  const [open, setOpen] = useState<string | null>(null);
  const [tried, setTried] = useState<{ id: string; sizes: Record<string, number> } | null>(null);
  const ideas = concept?.ideas ?? [];
  /** What she draws comes last. Else the one you opened, or chose, or the only one. */
  const idea = (running ? ideas.at(-1) : (ideas.find(({ id }) => id === open) ?? (open === null ? ideas.find(({ id }) => id === chosen) : undefined) ?? (ideas.length === 1 ? ideas[0] : undefined))) ?? null;
  const own = !running && tried && tried.id === idea?.id ? tried.sizes : {};
  const { mechanism, worked, wrong } = useMechanism(idea, own);
  const stands = useStand(running ? null : mechanism, running ? null : (worked?.play ?? null));
  const show = (id: string | null) => {
    stands.reset();
    setTried(null);
    setOpen(id);
  };
  const size = (name: string, value: number, done: boolean) => {
    if (!idea) return;
    const next = { ...own, [name]: value };
    setTried({ id: idea.id, sizes: next });
    if (done) onSizes?.(idea.id, next);
  };
  return { idea, ideas, mechanism, worked, wrong, stands, sizes: Object.fromEntries((idea?.sizes ?? []).map(({ name, value }) => [name, own[name] ?? value])), show, size };
}
export type ConceptShown = ReturnType<typeof useConcept>;
