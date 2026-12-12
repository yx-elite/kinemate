"use client";

import { MotionFile, motionFromProposal, type ProposalListed } from "@kinemate/schema";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

const Saved = MotionFile.nullable();

/**
 * The module's motion as the timeline shows it. `saved` is motion.json, null before you accept a
 * proposal and undefined until read. While the newest proposal is not the one you accepted, its
 * draft plays instead (`draft`), and `accept` saves everything it found as motion.json, in the
 * window that builds.
 */
export function useMotion(workspaceId: string, moduleId: string, newest: ProposalListed | undefined) {
  const route = moduleApi(workspaceId, moduleId, "motion");
  const [saved, setSaved] = useState<MotionFile | null>();
  const [accepting, setAccepting] = useState(false);
  // Read again when a new proposal comes: a teammate may have accepted it.
  const newestId = newest?.id;
  useEffect(() => {
    let live = true;
    api
      .get(route, Saved)
      .then((read) => live && setSaved(read))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [route, newestId]);
  const draft = useMemo(() => (saved !== undefined && newest && newest.id !== saved?.fromProposal ? motionFromProposal(newest.id, newest.proposal) : null), [saved, newest]);
  const accept = async () => {
    if (!draft) return;
    setAccepting(true);
    try {
      setSaved(await api.post(route, MotionFile, { window: windowId(), accept: draft.fromProposal }));
    } catch (failure) {
      toast.error((failure as Error).message);
    } finally {
      setAccepting(false);
    }
  };
  return { motion: draft ?? saved ?? null, draft: draft !== null, accept, accepting };
}
