"use client";

import { LookFile, type ModuleSummary, RevisionRow } from "@kinemate/schema";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useState } from "react";
import { z } from "zod";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { sharedMap } from "@/lib/shared-map";
import type { Job } from "./photographer";
import { farModelSrc, shownOf } from "./processed";
import { keepShots, keptShots } from "./shot-store";

/** A machine's pictures as a card shows them: `still` is the address of the middle one, and `frames` all of them, from one side round to the other. */
export type MachineShots = { still: string; frames: readonly Blob[] };

/** What this tab knows already, by machine: its pictures, or null when it has none to show, whether that is all of them, and the change of the module they are of. */
type Known = { updatedAt: string; shots: MachineShots | null; whole: boolean };
const known = sharedMap<Known>();
const keyOf = ({ key, updatedAt, turns }: Pick<Job, "key" | "updatedAt" | "turns">) => `${key}@${updatedAt}${turns ? " turns" : ""}`;

/** The machines that show on the page now, in the order they came, each with how many places show it, and in how many of them it turns. */
type Wanted = { key: string; workspaceId: string; module: ModuleSummary; places: number; turning: number };
const wanted = new Map<string, Wanted>();

const shownAs = (frames: Blob[]): MachineShots => ({ still: URL.createObjectURL(frames[Math.floor(frames.length / 2)]), frames });

/** Whether the still of a machine is there, of how it is now. */
const hasStill = ({ key, module }: Wanted) => known.get(key)?.updatedAt === module.updatedAt;
/** The next machine to take pictures of. First the still of each one that shows, so the page is full soon, then the pictures they turn with, of those that turn. */
const nextWanted = () => {
  const shown = [...wanted.values()];
  return shown.find((machine) => !hasStill(machine)) ?? shown.find((machine) => machine.turning > 0 && !known.get(machine.key)!.whole) ?? null;
};
/** Whether the next one has its still already. */
const nextTurns = () => {
  const next = nextWanted();
  return next !== null && hasStill(next);
};

/**
 * The pictures of a module's machine: undefined while it waits its turn, and null for one with nothing to show, such as
 * a module with no STEP file. They are taken once by `ShotMaker` and kept in this browser. The still comes first, with no `frames` beside it,
 * and is all there is where the machine never `turns`. After a change to the module the old ones show until the new ones are there.
 * A machine that is not `near` the part of the page you see waits until it is, so a page with hundreds of them starts with those you look at.
 */
export function useMachineShots(workspaceId: string, module: ModuleSummary, { turns = true, near = true } = {}): MachineShots | null | undefined {
  const key = `${workspaceId}/${module.id}`;
  const ask = useEffectEvent(() => {
    if (!module.revision || !near) return;
    const before = wanted.get(key);
    wanted.set(key, { key, workspaceId, module, places: (before?.places ?? 0) + 1, turning: (before?.turning ?? 0) + Number(turns) });
    known.tell();
    return () => {
      const machine = wanted.get(key)!;
      machine.places -= 1;
      machine.turning -= Number(turns);
      if (machine.places === 0) wanted.delete(key);
      known.tell();
    };
  });
  useEffect(() => ask(), [key, module.revision, module.updatedAt, turns, near]);
  const found = known.useValue(key);
  return module.revision ? found?.shots : null;
}

/** The hidden view brings the 3D viewer with it, so a page without machines never loads it. */
const Photographer = dynamic(() => import("./photographer").then((found) => found.Photographer), { ssr: false });

/**
 * Takes the pictures every `useMachineShots` on the page waits for, one machine after another in one hidden 3D
 * view, because a browser runs only a few 3D views at once. The app has one. It rests on a module's 3D
 * stage, which needs the graphics chip for itself.
 */
export function ShotMaker() {
  const waits = usePathname().endsWith("/model");
  const next = known.useWith(nextWanted, null);
  const turns = known.useWith(nextTurns, false);
  const [job, setJob] = useState<Job | null>(null);
  const nextKey = next && keyOf({ ...next, updatedAt: next.module.updatedAt, turns });

  /** The pictures to take of the next one, or nothing when the ones kept are still right or it has no machine. */
  const look = useEffectEvent(async (gone: () => boolean): Promise<Job | void> => {
    if (!next) return;
    const { key, workspaceId, module } = next;
    const { updatedAt } = module;
    const kept = await keptShots(key);
    if (gone()) return;
    if (kept) {
      const shots = known.get(key)?.shots ?? shownAs(kept.frames);
      if (kept.updatedAt === updatedAt && (kept.whole || !turns)) {
        // Kept again, so the store knows it was looked at just now.
        void keepShots(key, kept);
        return known.set(key, { updatedAt, shots, whole: kept.whole });
      }
      if (!known.get(key)) known.set(key, { updatedAt: kept.updatedAt, shots, whole: kept.whole });
    }
    try {
      const [revisions, chosen] = await Promise.all([api.get(moduleApi(workspaceId, module.id, "revisions"), z.array(RevisionRow)), api.get(moduleApi(workspaceId, module.id, "look"), LookFile)]);
      if (gone()) return;
      const revision = shownOf(revisions);
      if (!revision) return known.set(key, { updatedAt, shots: null, whole: true });
      const stamp = JSON.stringify([revision.id, revision.model.madeAt, revision.placement, chosen.light, chosen.materials]);
      if (kept?.stamp === stamp && (kept.whole || !turns)) {
        void keepShots(key, { ...kept, updatedAt });
        return known.set(key, { updatedAt, shots: known.get(key)!.shots, whole: kept.whole });
      }
      return { key, updatedAt, stamp, turns, revision, look: chosen, src: farModelSrc(workspaceId, module.id, revision) };
    } catch {
      if (!gone()) known.set(key, { updatedAt, shots: known.get(key)?.shots ?? null, whole: true });
    }
  });
  useEffect(() => {
    if (!nextKey || waits) return;
    let left = false;
    void look(() => left).then((found) => found && !left && setJob(found));
    return () => {
      left = true;
    };
  }, [nextKey, waits]);

  if (!job || waits || keyOf(job) !== nextKey) return null;
  return (
    <Photographer
      key={nextKey}
      job={job}
      onShots={(frames, whole) => {
        const { key, updatedAt, stamp } = job;
        const before = known.get(key)?.shots;
        known.set(key, { updatedAt, shots: frames.length > 0 ? shownAs(frames) : null, whole });
        // The page shows the new still now, so the browser can let the old one go.
        if (before) URL.revokeObjectURL(before.still);
        if (frames.length > 0) void keepShots(key, { stamp, updatedAt, frames, whole });
      }}
    />
  );
}
