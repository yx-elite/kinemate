"use client";

import { LookFile, type ModuleSummary, RevisionRow } from "@kinemate/schema";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useRef, useState } from "react";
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

/** How many modules check IndexedDB and fetch revision/look metadata concurrently while one `Photographer` renders. */
const CHECK_POOL = 5;

/** The machines that show on the page now, in the order they came, each with how many places show it. */
type Wanted = { key: string; workspaceId: string; module: ModuleSummary; places: number };
const wanted = new Map<string, Wanted>();

/** Revision signature bumped whenever `wanted` or `known` changes so `ShotMaker` re-schedules cleanly. */
const wantedVersion = () => [...wanted.values()].map(({ key, module }) => `${key}@${module.updatedAt}:${known.get(key)?.updatedAt ?? ""}`).join("|");

/** Checks IndexedDB and module metadata for one wanted machine, returning a render `Job` only when a fresh shot is needed. */
async function inspectWanted({ key, workspaceId, module }: Wanted, stale: () => boolean): Promise<Job | null> {
  const { updatedAt } = module;
  try {
    const kept = await keptShot(key);
    if (stale()) return null;
    if (kept) {
      if (kept.updatedAt === updatedAt) {
        const shot = known.get(key)?.shot ?? URL.createObjectURL(kept.picture);
        // Kept again, so the store knows it was looked at just now.
        void keepShot(key, kept);
        known.set(key, { updatedAt, shot });
        return null;
      }
      if (!known.get(key)?.shot) known.set(key, { updatedAt: kept.updatedAt, shot: URL.createObjectURL(kept.picture) });
    }
    const [revisions, chosen] = await Promise.all([api.get(moduleApi(workspaceId, module.id, "revisions"), z.array(RevisionRow)), api.get(moduleApi(workspaceId, module.id, "look"), LookFile)]);
    if (stale()) return null;
    const revision = shownOf(revisions);
    if (!revision) {
      known.set(key, { updatedAt, shot: null });
      return null;
    }
    const stamp = JSON.stringify([revision.id, revision.model.madeAt, revision.placement, chosen.light, chosen.materials]);
    if (kept?.stamp === stamp) {
      const shot = known.get(key)?.shot ?? URL.createObjectURL(kept.picture);
      void keepShot(key, { ...kept, updatedAt });
      known.set(key, { updatedAt, shot });
      return null;
    }
    return { key, updatedAt, stamp, revision, look: chosen, src: farModelSrc(workspaceId, module.id, revision) };
  } catch {
    if (!stale()) known.set(key, { updatedAt, shot: known.get(key)?.shot ?? null });
    return null;
  }
}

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
 * Takes the picture every `useMachineShot` on the page waits for, one machine after another in one persistent hidden 3D
 * view, because a browser runs only a few 3D views at once. The app has one. It rests on a module's 3D
 * stage and Compare page, which need the graphics chip for themselves, and unmounts once the queue is idle.
 */
export function ShotMaker() {
  const pathname = usePathname();
  const waits = pathname.endsWith("/model") || pathname.endsWith("/compare");
  const revisionTick = known.useWith(wantedVersion, "");
  const [active, setActive] = useState<Job | null>(null);
  const [mounted, setMounted] = useState(false);

  const activeRef = useRef<Job | null>(null);
  const checking = useRef(new Set<string>());
  const ready = useRef(new Map<string, Job>());
  const generation = useRef(0);
  const waitsRef = useRef(waits);

  const setActiveJob = (next: Job | null) => {
    activeRef.current = next;
    setActive(next);
  };

  const schedule = () => {
    if (waitsRef.current) {
      generation.current += 1;
      checking.current.clear();
      ready.current.clear();
      setActiveJob(null);
      setMounted(false);
      return;
    }

    const wantedIds = new Set<string>();
    const pending: Wanted[] = [];
    for (const item of wanted.values()) {
      if (known.get(item.key)?.updatedAt === item.module.updatedAt) continue;
      wantedIds.add(keyOf({ key: item.key, updatedAt: item.module.updatedAt }));
      pending.push(item);
    }

    // Drop queued jobs whose module scrolled out of sight, updated, or was already resolved.
    for (const id of ready.current.keys()) {
      if (!wantedIds.has(id)) ready.current.delete(id);
    }
    if (activeRef.current && !wantedIds.has(keyOf(activeRef.current))) {
      setActiveJob(null);
    }

    // Promote the earliest wanted ready job if Photographer is free.
    if (!activeRef.current) {
      for (const item of pending) {
        const id = keyOf({ key: item.key, updatedAt: item.module.updatedAt });
        const found = ready.current.get(id);
        if (!found) continue;
        ready.current.delete(id);
        setActiveJob(found);
        break;
      }
    }

    // Fill the parallel metadata check pool so Photographer never stalls between modules.
    const activeId = activeRef.current ? keyOf(activeRef.current) : null;
    const runGen = generation.current;
    for (const item of pending) {
      if (checking.current.size >= CHECK_POOL) break;
      const id = keyOf({ key: item.key, updatedAt: item.module.updatedAt });
      if (id === activeId || checking.current.has(id) || ready.current.has(id)) continue;
      checking.current.add(id);
      const stale = () => generation.current !== runGen || wanted.get(item.key)?.module.updatedAt !== item.module.updatedAt || known.get(item.key)?.updatedAt === item.module.updatedAt;
      void inspectWanted(item, stale).then((job) => {
        if (generation.current !== runGen) return;
        checking.current.delete(id);
        if (job && !stale()) ready.current.set(id, job);
        schedule();
      });
    }

    const hasWork = Boolean(activeRef.current) || ready.current.size > 0 || checking.current.size > 0;
    if (!hasWork) setMounted(false);
    else if (activeRef.current) setMounted(true);
  };

  const runSchedule = useEffectEvent(schedule);

  useEffect(() => {
    waitsRef.current = waits;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) runSchedule();
    });
    return () => {
      cancelled = true;
    };
  }, [revisionTick, waits]);

  useEffect(
    () => () => {
      generation.current += 1;
      checking.current.clear();
      ready.current.clear();
      activeRef.current = null;
    },
    [],
  );

  const handleShot = (done: Job, picture: Blob | null) => {
    if (waitsRef.current || !activeRef.current || keyOf(activeRef.current) !== keyOf(done)) return;
    const { key, updatedAt, stamp } = done;
    const before = known.get(key)?.shot;
    known.set(key, { updatedAt, shot: picture && URL.createObjectURL(picture) });
    // The page shows the new one now, so the browser can let the old one go.
    if (before) URL.revokeObjectURL(before);
    if (picture) void keepShot(key, { stamp, updatedAt, picture });
    setActiveJob(null);
    schedule();
  };

  if (waits || !mounted) return null;
  return <Photographer job={active} onShot={handleShot} />;
}
