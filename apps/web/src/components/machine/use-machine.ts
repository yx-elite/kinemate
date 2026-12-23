"use client";

import { LookFile, type ModuleSummary, MotionFile, RevisionRow, VersionList } from "@kinemate/schema";
import { useEffect } from "react";
import { z } from "zod";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { sharedMap } from "@/lib/shared-map";
import { isProcessed, type Processed } from "./processed";

/** A module's machine as it is now: its STEP files, newest first, the newest one that is processed, its look, its cycle if it has one, and its saved versions. */
export type MachineNow = { revisions: RevisionRow[]; shown: Processed | null; look: LookFile; motion: MotionFile | null; versions: VersionList };

/** The machines read so far, and which change of the module each is of. Null for one that can't be read. */
const read = sharedMap<{ updatedAt: string; machine: MachineNow | null }>();

/**
 * Reads a module's machine once it shows. Undefined until then, and null when it can't be read. One you looked at before
 * shows at once, and is read again only when its module changed.
 */
export function useMachine(workspaceId: string, { id, updatedAt }: Pick<ModuleSummary, "id" | "updatedAt">): MachineNow | null | undefined {
  const key = `${workspaceId}/${id}`;
  useEffect(() => {
    if (read.get(key)?.updatedAt === updatedAt) return;
    const of = (route: Parameters<typeof moduleApi>[2]) => moduleApi(workspaceId, id, route);
    Promise.all([api.get(of("revisions"), z.array(RevisionRow)), api.get(of("look"), LookFile), api.get(of("motion"), MotionFile.nullable()), api.get(of("versions"), VersionList)]).then(
      ([revisions, look, motion, versions]) => read.set(key, { updatedAt, machine: { revisions, shown: revisions.find(isProcessed) ?? null, look, motion: motion && motion.steps.length > 0 ? motion : null, versions } }),
      () => read.set(key, { updatedAt, machine: null }),
    );
  }, [key, workspaceId, id, updatedAt]);
  return read.useValue(key)?.machine;
}
