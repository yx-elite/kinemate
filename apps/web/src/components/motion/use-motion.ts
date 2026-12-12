"use client";

import { acceptSteps, applyChanges, changesBetween, editStep, EMPTY_MOTION, mergeProposal, type MotionChange, MotionFile, type MotionStep, type ProposalListed } from "@kinemate/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { History } from "@/components/model/use-history";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

const Saved = MotionFile.nullable();

/**
 * The module's motion as the timeline shows it. `saved` is motion.json, null before anything was
 * accepted and undefined until read. While the newest proposal is not the one you took whole, the
 * motion it would make plays instead (`draft`, see `mergeProposal`), and `accept` saves all of it as
 * motion.json. `approve` approves steps, or takes their approval away; approving a step of the
 * draft first takes it into motion.json, so you can accept a draft step by step.
 *
 * `change` is the one path for every edit to the saved motion: it shows the change at once, saves
 * it, and puts it in `history`, whose undo and redo come back through the same path. An edit of
 * yours to an approved step's time, profile or travel takes its approval away (`editStep`). A
 * change that doesn't fit, such as a loop, is refused here before anything is sent. Only in the
 * window that builds. `you` is the name an approval keeps.
 */
export function useMotion(workspaceId: string, moduleId: string, newest: ProposalListed | undefined, canEdit: boolean, history: History, you = "You") {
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
  const latest = useRef(saved);
  useEffect(() => {
    latest.current = saved;
  });
  const draft = useMemo(() => (saved !== undefined && newest && newest.id !== saved?.fromProposal ? mergeProposal(saved, newest.id, newest.proposal) : null), [saved, newest]);

  /** Saves run one after another, in the order they were made. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const post = (body: object) => {
    const sent = sending.current.then(() => api.post(route, MotionFile, { window: windowId(), ...body }));
    sending.current = sent.catch(() => undefined);
    return sent;
  };

  /**
   * Makes `changes`, and keeps them for undo unless they are an undo or redo. Gives whether they fit.
   * A step added or removed, and an approval, is one undo step of its own, however quick the next change.
   */
  const change = (changes: readonly MotionChange[], record = true, alone = false): boolean => {
    if (saved === undefined || !canEdit || changes.length === 0) return false;
    const base = saved ?? EMPTY_MOTION;
    // An undo or redo puts back exactly what was, approvals too.
    const made = record ? changes.map((one) => (one.change === "step" ? { ...one, step: editStep(base.steps.find((step) => step.id === one.step.id), one.step) } : one)) : changes;
    let checked;
    try {
      checked = MotionFile.safeParse(applyChanges(base, made));
    } catch (failure) {
      toast.error((failure as Error).message);
      return false;
    }
    if (!checked.success) {
      toast.error(checked.error.issues.map((issue) => issue.message).join(" "));
      return false;
    }
    if (record) history.record("motion", base, checked.data, alone || made.some((one) => one.change === "add" || one.change === "remove"));
    setSaved(checked.data);
    post({ changes: made }).catch((failure: Error) => {
      toast.error(failure.message);
      void read();
    });
    return true;
  };
  // Undo and redo put the motion back through the same path, as the changes between the two.
  useEffect(() => history.follow("motion", (value) => saved !== undefined && change(changesBetween(saved ?? EMPTY_MOTION, value as MotionFile), false)));

  /**
   * Approves the steps `ids`, or takes their approval away. A step of the draft that isn't saved as
   * it shows is taken into motion.json first, approved.
   */
  const approve = (ids: readonly string[], on: boolean): boolean => {
    if (saved === undefined) return false;
    const base = saved ?? EMPTY_MOTION;
    const marked = (step: MotionStep): MotionStep => {
      if (!ids.includes(step.id)) return step;
      if (on) return { ...step, approved: { by: you, at: new Date().toISOString() } };
      const rest = { ...step };
      delete rest.approved;
      return rest;
    };
    const next = on && draft ? acceptSteps(saved, draft, ids, { by: you, at: new Date().toISOString() }) : { ...base, steps: base.steps.map(marked) };
    return change(changesBetween(base, next), true, true);
  };

  /**
   * Kinora changed the saved motion in the helper, or you undid its changes there: shows the file as
   * it is now, given or read again, and puts the change in `history` as one step of its own.
   */
  const took = async (after?: MotionFile) => {
    // Called from the chat's news, which may hold an older copy of this function.
    const before = latest.current;
    const now = after ?? (await api.get(route, Saved).catch(() => undefined));
    if (!now) return;
    if (before !== undefined) history.record("motion", before ?? EMPTY_MOTION, now, true);
    setSaved(now);
  };

  const accept = async () => {
    if (!draft) return;
    setAccepting(true);
    const before = saved;
    try {
      const after = await post({ accept: draft.fromProposal });
      setSaved(after);
      // Undo takes it back, through the same path as any change.
      history.record("motion", before ?? EMPTY_MOTION, after, true);
    } catch (failure) {
      toast.error((failure as Error).message);
    } finally {
      setAccepting(false);
    }
  };
  return { motion: draft ?? saved ?? null, draft: draft !== null, saved, accept, accepting, change, approve, took, canApprove: canEdit && saved !== undefined, canChange: canEdit && !draft && !!saved };
}

export type MotionState = ReturnType<typeof useMotion>;
