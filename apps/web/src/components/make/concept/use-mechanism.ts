"use client";

import { type DriveSum, drivesOf, ideaSoFar, type Measured, measuredOf, type Mechanism, mechanismOf, type Play, playOf } from "@kinemate/make/concept";
import type { ConceptIdea } from "@kinemate/schema";
import { useDeferredValue, useMemo } from "react";

export type Worked = { mechanism: Mechanism; play: Play; drives: DriveSum[]; measured: Measured };

/** Everything the programs say of an idea with these sizes. `wrong` says why it can't be drawn with them; then it stays as it was. Nothing of this asks the AI. */
export function useMechanism(idea: ConceptIdea | null, sizes: Record<string, number>): { mechanism: Mechanism | null; worked: Worked | null; wrong: string | null } {
  // The idea comes again with each news. Only another one is worked out again.
  const text = JSON.stringify(idea);
  const own = useMemo(() => JSON.parse(text) as ConceptIdea | null, [text]);
  const asked = JSON.stringify(sizes);
  const { mechanism, wrong } = useMemo(() => {
    if (!own) return { mechanism: null, wrong: null };
    const { mechanism, problems } = mechanismOf(own, JSON.parse(asked) as Record<string, number>);
    return mechanism ? { mechanism, wrong: null } : { mechanism: ideaSoFar(own)?.mechanism ?? null, wrong: asked === "{}" ? null : (problems[0]?.text ?? null) };
  }, [own, asked]);
  // The lines follow the pointer at once, and the sums come just after.
  const calm = useDeferredValue(mechanism);
  const worked = useMemo((): Worked | null => {
    if (!calm) return null;
    const play = playOf(calm);
    return { mechanism: calm, play, drives: drivesOf(calm, play.at), measured: measuredOf(calm, play) };
  }, [calm]);
  return { mechanism, worked, wrong };
}
