"use client";

import { applyChanges, changesBetween, type MotionChange, MotionFile, motionFromProposal, type ProposalListed } from "@kinemate/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { History } from "@/components/model/use-history";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

const Saved = MotionFile.nullable();

/**
 * The module's motion as the timeline shows it. `saved` is motion.json, null before you accept a
 * proposal and undefined until read. While the newest proposal is not the one you accepted, its
 * draft plays instead (`draft`), and `accept` saves everything it found as motion.json.
 *
 * `change` is the one path for every edit to the saved motion: it shows the change at once, saves
 * it, and puts it in `history`, whose undo and redo come back through the same path. A change that
 * doesn't fit, such as a loop, is refused here before anything is sent. Only in the window that builds.
 */
export function useMotion(workspaceId: string, moduleId: string, newest: ProposalListed | undefined, canEdit: boolean, history: History) {
  const route = moduleApi(workspaceId, moduleId, "motion");
  const [saved, setSaved] = useState<MotionFile | null>();
  const [accepting, setAccepting] = useState(false);
  // Read again when a new proposal comes: a teammate may have accepted it.
  const newestId = newest?.id;
  const read = () =>
    api
      .get(route, Saved)
      .then(setSaved)
      .catch(() => undefined);
  useEffect(() => {
    let live = true;
    api
      .get(route, Saved)
      .then((found) => live && setSaved(found))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [route, newestId]);
  const draft = useMemo(() => (saved !== undefined && newest && newest.id !== saved?.fromProposal ? motionFromProposal(newest.id, newest.proposal) : null), [saved, newest]);

  /** Saves run one after another, in the order they were made. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const post = (body: object) => {
    const sent = sending.current.then(() => api.post(route, MotionFile, { window: windowId(), ...body }));
    sending.current = sent.catch(() => undefined);
    return sent;
  };

  /** Makes `changes`, and keeps them for undo unless they are an undo or redo. Gives whether they fit. */
  const change = (changes: readonly MotionChange[], record = true): boolean => {
    if (!saved || !canEdit || changes.length === 0) return false;
    let checked;
    try {
      checked = MotionFile.safeParse(applyChanges(saved, changes));
    } catch (failure) {
      // An undo from before Accept all replaced the steps.
      toast.error((failure as Error).message);
      return false;
    }
    if (!checked.success) {
      toast.error(checked.error.issues.map((issue) => issue.message).join(" "));
      return false;
    }
    if (record) history.record("motion", saved, checked.data);
    setSaved(checked.data);
    post({ changes }).catch((failure: Error) => {
      toast.error(failure.message);
      void read();
    });
    return true;
  };
  // Undo and redo put the motion back through the same path, as the changes between the two.
  useEffect(() => history.follow("motion", (value) => saved && change(changesBetween(saved, value as MotionFile), false)));

  const accept = async () => {
    if (!draft) return;
    setAccepting(true);
    try {
      setSaved(await post({ accept: draft.fromProposal }));
    } catch (failure) {
      toast.error((failure as Error).message);
    } finally {
      setAccepting(false);
    }
  };
  return { motion: draft ?? saved ?? null, draft: draft !== null, saved, accept, accepting, change, canChange: canEdit && !draft && !!saved };
}

export type MotionState = ReturnType<typeof useMotion>;
