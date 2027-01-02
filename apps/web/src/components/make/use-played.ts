"use client";

import { cycleOf, type Resolved } from "@kinemate/make";
import type { MakeHandle, MakeReach } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { type RefObject, useEffect, useMemo, useState } from "react";
import type { Playing } from "./talk-stage";
import { useCycle } from "./use-cycle";
import { apartAt, type Exploded, explodedOf } from "./ways-apart";

/** How long the machine stands apart before it goes together, and how long it then stands finished, in seconds. */
const [WAITS, STAND] = [0.6, 1.5];

/**
 * What the 3D view plays: the machine's own cycle, or, pulled apart, how it goes together part by part, without the parts in `hidden`. While its parts still come in
 * (`rests`) it stands at rest. `far` is the room it takes with all its movements.
 */
export function usePlayed(view: RefObject<MakeHandle | null>, machine: Resolved | null, far: MakeReach | undefined, shown: boolean, hidden: ReadonlySet<string>, rests: boolean) {
  const [apart, setApart] = useState(false);
  const exploded = useMemo(() => (apart && !rests && machine ? explodedOf(machine, hidden) : null), [apart, rests, machine, hidden]);
  const motion = useMemo(() => machine && cycleOf(machine), [machine]);
  const long = exploded ? WAITS + exploded.long + STAND : (machine?.seconds ?? 0);
  const cycle = useCycle({
    of: exploded ?? machine,
    long,
    shown: shown && !rests,
    pose: (seconds) => {
      if (rests) view.current?.pose({});
      else if (exploded) view.current?.pose(apartAt(exploded, seconds - WAITS));
      else if (motion) view.current?.pose(motion.at(seconds));
    },
  });
  const reach = useMemo(() => exploded?.reach ?? far, [exploded, far]);
  useEffect(() => view.current?.fitView(), [apart, view]);
  const played: Playing = exploded && machine ? { ...cycle, words: stepWords(exploded, machine, cycle.at - WAITS) } : cycle;
  return {
    cycle: played,
    reach,
    apart,
    setApart: (next: boolean) => {
      cycle.go(0);
      setApart(next);
    },
  };
}

/** The part that goes on now, such as "3 of 12: Head Plate". */
function stepWords({ steps, long }: Exploded, machine: Resolved, at: number): string {
  const k = Math.max(0, steps.findLastIndex((step) => step.at <= at));
  const name = at < long ? machine.parts.find((part) => part.id === steps[k]?.part)?.name : undefined;
  return name ? t("make.assembly.step", { n: k + 1, all: steps.length, name }) : t("make.assembly.done");
}
