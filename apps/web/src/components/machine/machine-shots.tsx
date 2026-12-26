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
import { keepShot, keptShot } from "./shot-store";

/** A machine's picture as a card shows it: its address. */
export type MachineShot = string;

/** What this tab knows already, by machine: its picture, or null when it has none to show, and the change of the module it is of. */
type Known = { updatedAt: string; shot: MachineShot | null };
const known = sharedMap<Known>();
const keyOf = ({ key, updatedAt }: Pick<Job, "key" | "updatedAt">) => `${key}@${updatedAt}`;

/** The machines that show on the page now, in the order they came, each with how many places show it. */
type Wanted = { key: string; workspaceId: string; module: ModuleSummary; places: number };
const wanted = new Map<string, Wanted>();

/** The next machine to take the picture of: the first one that shows and has none of how it is now. */
const nextWanted = () => [...wanted.values()].find(({ key, module }) => known.get(key)?.updatedAt !== module.updatedAt) ?? null;

/**
 * The picture of a module's machine: undefined while it waits its turn, and null for one with nothing to show, such as
 * a module with no STEP file. It is taken once by `ShotMaker` and kept in this browser. After a change to the module the old
 * one shows until the new one is there. A machine that is not `near` the part of the page you see waits until it is, so a
 * page with hundreds of them starts with those you look at.
 */
export function useMachineShot(workspaceId: string, module: ModuleSummary, { near = true } = {}): MachineShot | null | undefined {
  const key = `${workspaceId}/${module.id}`;
  const ask = useEffectEvent(() => {
    if (!module.revision || !near) return;
    wanted.set(key, { key, workspaceId, module, places: (wanted.get(key)?.places ?? 0) + 1 });
    known.tell();
    return () => {
      const machine = wanted.get(key)!;
      machine.places -= 1;
      if (machine.places === 0) wanted.delete(key);
      known.tell();
    };
  });
  useEffect(() => ask(), [key, module.revision, module.updatedAt, near]);
  const found = known.useValue(key);
  return module.revision ? found?.shot : null;
}

/** The hidden view brings the 3D viewer with it, so a page without machines never loads it. */
const Photographer = dynamic(() => import("./photographer").then((found) => found.Photographer), { ssr: false });

/**
 * Takes the picture every `useMachineShot` on the page waits for, one machine after another in one hidden 3D
 * view, because a browser runs only a few 3D views at once. The app has one. It rests on a module's 3D
 * stage, which needs the graphics chip for itself.
 */
export function ShotMaker() {
  const waits = usePathname().endsWith("/model");
  const next = known.useWith(nextWanted, null);
  const [job, setJob] = useState<Job | null>(null);
  const nextKey = next && keyOf({ ...next, updatedAt: next.module.updatedAt });

  /** The picture to take of the next one, or nothing when the one kept is still right or it has no machine. */
  const look = useEffectEvent(async (gone: () => boolean): Promise<Job | void> => {
    if (!next) return;
    const { key, workspaceId, module } = next;
    const { updatedAt } = module;
    const kept = await keptShot(key);
    if (gone()) return;
    if (kept) {
      const shot = known.get(key)?.shot ?? URL.createObjectURL(kept.picture);
      if (kept.updatedAt === updatedAt) {
        // Kept again, so the store knows it was looked at just now.
        void keepShot(key, kept);
        return known.set(key, { updatedAt, shot });
      }
      if (!known.get(key)) known.set(key, { updatedAt: kept.updatedAt, shot });
    }
    try {
      const [revisions, chosen] = await Promise.all([api.get(moduleApi(workspaceId, module.id, "revisions"), z.array(RevisionRow)), api.get(moduleApi(workspaceId, module.id, "look"), LookFile)]);
      if (gone()) return;
      const revision = shownOf(revisions);
      if (!revision) return known.set(key, { updatedAt, shot: null });
      const stamp = JSON.stringify([revision.id, revision.model.madeAt, revision.placement, chosen.light, chosen.materials]);
      if (kept?.stamp === stamp) {
        void keepShot(key, { ...kept, updatedAt });
        return known.set(key, { updatedAt, shot: known.get(key)!.shot });
      }
      return { key, updatedAt, stamp, revision, look: chosen, src: farModelSrc(workspaceId, module.id, revision) };
    } catch {
      if (!gone()) known.set(key, { updatedAt, shot: known.get(key)?.shot ?? null });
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
      onShot={(picture) => {
        const { key, updatedAt, stamp } = job;
        const before = known.get(key)?.shot;
        known.set(key, { updatedAt, shot: picture && URL.createObjectURL(picture) });
        // The page shows the new one now, so the browser can let the old one go.
        if (before) URL.revokeObjectURL(before);
        if (picture) void keepShot(key, { stamp, updatedAt, picture });
      }}
    />
  );
}
