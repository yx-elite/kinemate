"use client";

import { cyclesOf, LookFile, type ModuleSummary, RevisionRow, SavedMotion, VersionList } from "@kinemate/schema";
import { useEffect } from "react";
import { z } from "zod";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { sharedMap } from "@/lib/shared-map";
import { type Processed, shownOf } from "./processed";

/** A module's machine as it is now: its STEP files, newest first, the one to show (`shownOf`), its look, its motion with every cycle if one of them has a step, and its saved versions. */
export type MachineNow = { revisions: RevisionRow[]; shown: Processed | null; look: LookFile; motion: SavedMotion | null; versions: VersionList };

/** The look-only subset used when turning a module tile on hover, kept separate so it never overwrites `read` with `motion: null`. */
export type MachineLook = { revisions: RevisionRow[]; shown: Processed | null; look: LookFile };

/** The machines read so far, and which change of the module each is of. Null for one that can't be read. */
const read = sharedMap<{ updatedAt: string; machine: MachineNow | null }>();
/** Separate cache for hover previews that only need revisions and look. */
const readLook = sharedMap<{ updatedAt: string; machine: MachineLook | null }>();

/**
 * Reads a module's machine once it shows. Undefined until then, and null when it can't be read. One you looked at before
 * shows at once, and is read again only when its module changed. One with no machine yet is always read again: it may be processed by now.
 */
export function useMachine(workspaceId: string, { id, updatedAt }: Pick<ModuleSummary, "id" | "updatedAt">): MachineNow | null | undefined {
  const key = `${workspaceId}/${id}`;
  useEffect(() => {
    const before = read.get(key);
    if (before?.updatedAt === updatedAt && before.machine?.shown) return;
    const of = (route: Parameters<typeof moduleApi>[2]) => moduleApi(workspaceId, id, route);
    Promise.all([api.get(of("revisions"), z.array(RevisionRow)), api.get(of("look"), LookFile), api.get(of("cycles"), SavedMotion.nullable()), api.get(of("versions"), VersionList)]).then(
      ([revisions, look, motion, versions]) => {
        const shown = shownOf(revisions);
        read.set(key, { updatedAt, machine: { revisions, shown, look, motion: cyclesOf(motion).some(({ steps }) => steps.length > 0) ? motion : null, versions } });
        readLook.set(key, { updatedAt, machine: { revisions, shown, look } });
      },
      () => read.set(key, { updatedAt, machine: null }),
    );
  }, [key, workspaceId, id, updatedAt]);
  return read.useValue(key)?.machine;
}

/**
 * Lightweight hover reader: fetches only revisions and look (skipping motion and versions) in its own
 * cache so it never poisons `useMachine` with `motion: null`.
 */
export function useMachineLook(workspaceId: string, { id, updatedAt }: Pick<ModuleSummary, "id" | "updatedAt">): MachineLook | null | undefined {
  const key = `${workspaceId}/${id}`;
  useEffect(() => {
    const before = readLook.get(key);
    if (before?.updatedAt === updatedAt && before.machine?.shown) return;
    const full = read.get(key);
    if (full?.updatedAt === updatedAt && full.machine?.shown) {
      readLook.set(key, { updatedAt, machine: { revisions: full.machine.revisions, shown: full.machine.shown, look: full.machine.look } });
      return;
    }
    const of = (route: "revisions" | "look") => moduleApi(workspaceId, id, route);
    Promise.all([api.get(of("revisions"), z.array(RevisionRow)), api.get(of("look"), LookFile)]).then(
      ([revisions, look]) => readLook.set(key, { updatedAt, machine: { revisions, shown: shownOf(revisions), look } }),
      () => readLook.set(key, { updatedAt, machine: null }),
    );
  }, [key, workspaceId, id, updatedAt]);
  return readLook.useValue(key)?.machine;
}
