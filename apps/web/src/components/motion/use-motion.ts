"use client";

import { acceptSteps, applyChanges, changesBetween, changesOf, draftOf, editStep, EMPTY_MOTION, type MotionChange, MotionFile, type MotionStep, motionStamp, problemsOf, type ProposalListed, undoChanges } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { History } from "@/components/model/use-history";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { onModuleChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { without } from "@/lib/without";
import { useLandsBeforeVersion } from "@/hooks/use-lands-before-version";
import type { MadeMotion } from "./kinora-act";

const Saved = MotionFile.nullable();

/** The one message for saves that failed together. */
const SAVE_FAILED = "motion-save-failed";

/** Reads the module's motion.json from `route`: undefined when it can't be read. */
const readSaved = (route: string) => api.get(route, Saved).catch(() => undefined);

/** `motion` with `changes` made, or null when they don't fit, so the file is read instead. */
function withChanges(motion: MotionFile, changes: readonly MotionChange[]): MotionFile | null {
  try {
    const checked = MotionFile.safeParse(applyChanges(motion, changes));
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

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
 *
 * Every save names the motion it was made on, and the helper refuses one made on an older copy, such
 * as after another window of yours built here. The file is read again when the tab shows, when this
 * window starts or stops building, when the builder changed the module while you watch, and after a
 * save failed. With `version` it is that saved version's motion, read-only.
 *
 * `onChange` hears each change of the saved motion this window makes, so the tour's cameras go along: yours and
 * Kinora's, every undo and redo, and a refused save, which goes back. `drafted` says that a draft of Kinora's shows
 * before it or after it, as when you accept one, or undo that.
 */
export function useMotion(workspaceId: string, moduleId: string, newest: ProposalListed | undefined, canEdit: boolean, history: History, you = t("machine.builder.you"), version?: string, onChange?: (was: MotionFile, now: MotionFile, drafted: boolean) => void) {
  const route = moduleApi(workspaceId, moduleId, version ? `versions/${version}/motion` : "motion");
  const [saved, setSaved] = useState<MotionFile | null>();
  const [accepting, setAccepting] = useState(false);
  const latest = useRef(saved);
  const proposal = useRef(newest);
  useEffect(() => {
    latest.current = saved;
    proposal.current = newest;
  });
  const draft = useMemo(() => (saved === undefined ? null : draftOf(saved, newest)), [saved, newest]);
  /** The saved motion `was` became `now`. */
  const changed = (was: MotionFile, now: MotionFile) => onChange?.(was, now, [was, now].some((motion) => draftOf(motion, proposal.current) !== null));

  /** Saves run one after another, in the order they were made. `unsent` counts those not answered yet. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const unsent = useRef(0);
  /** Saves a change made on the motion `on`. */
  const post = (on: MotionFile | null, body: object) => {
    unsent.current += 1;
    const sent = sending.current.then(() => api.post(route, MotionFile, { window: windowId(), on: motionStamp(on), ...body })).finally(() => (unsent.current -= 1));
    sending.current = sent.catch(() => undefined);
    return sent;
  };
  useLandsBeforeVersion(() => sending.current);
  /** Whether a save failed since the file was last shown as it is: the motion shown may hold that save's change. */
  const failed = useRef(false);
  const show = (found: MotionFile | null) => {
    const [shown, now] = [latest.current ?? EMPTY_MOTION, found ?? EMPTY_MOTION];
    if (latest.current !== undefined && changesBetween(shown, now).length > 0) {
      // With no save of yours refused, someone else changed it: your steps don't know their work.
      if (!failed.current) history.forget("motion");
      history.found("motion", now);
      if (failed.current) changed(shown, now);
    }
    failed.current = false;
    latest.current = found;
    setSaved(found);
  };
  /**
   * Reads the file again in turn with the saves, so a save made before the read lands first. A save
   * made after it shows the file with its own answer. Nothing shows once `live` says no.
   */
  const readAgain = (live = () => true) => {
    sending.current = sending.current.then(() => readSaved(route)).then((found) => found !== undefined && unsent.current === 0 && live() && show(found));
  };
  // Read again when a new proposal comes, as a teammate may have accepted it, when this window starts
  // or stops building, when the tab shows, and when the builder changed the module while you watch:
  // another window may have changed the file meanwhile. A saved version never changes.
  const newestId = newest?.id;
  useEffect(() => {
    let live = true;
    const read = () => readAgain(() => live);
    const shown = () => document.visibilityState === "visible" && read();
    read();
    document.addEventListener("visibilitychange", shown);
    const stopHearing = version ? undefined : onModuleChanged(read);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", shown);
      stopHearing?.();
    };
  }, [route, newestId, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps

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
      toast.error(told(problemsOf(checked.error)));
      return false;
    }
    if (record) history.record("motion", base, checked.data, { alone: alone || made.some((one) => one.change === "add" || one.change === "remove") });
    changed(base, checked.data);
    setSaved(checked.data);
    post(base, { changes: made }).then(
      // Once a save failed, the last save's answer shows the file: it holds every save before it.
      (after) => failed.current && unsent.current === 0 && show(after),
      (failure: Error) => {
        // The saves made on top of a refused one are refused too: one message says it for all.
        toast.error(failure.message, { id: SAVE_FAILED });
        failed.current = true;
        readAgain();
      },
    );
    return true;
  };
  // Undo and redo put the motion back through the same path, as the changes between the two.
  useEffect(() => history.follow("motion", (value) => saved !== undefined && change(changesBetween(saved ?? EMPTY_MOTION, value as MotionFile), false)));

  /**
   * Approves the steps `ids`, or takes their approval away. A step that is approved already keeps who
   * approved it, and when. A step of the draft that isn't saved as it shows is taken into motion.json
   * first, approved.
   */
  const approve = (ids: readonly string[], on: boolean): boolean => {
    if (saved === undefined) return false;
    if (accepting) {
      waiting.current.push([ids, on]);
      return true;
    }
    const base = saved ?? EMPTY_MOTION;
    const marked = (step: MotionStep): MotionStep => {
      if (!ids.includes(step.id) || (on && step.approved)) return step;
      return on ? { ...step, approved: { by: you, at: new Date().toISOString() } } : without(step, "approved");
    };
    const next = on && draft ? acceptSteps(saved, draft, ids, { by: you, at: new Date().toISOString() }) : { ...base, steps: base.steps.map(marked) };
    return change(changesBetween(base, next), true, true);
  };
  /** Approvals made while Accept all is being saved: made on the motion before it, they would be refused. Each goes once the one before it shows. */
  const waiting = useRef<Parameters<typeof approve>[]>([]);
  useEffect(() => {
    if (accepting) return;
    for (let next = waiting.current.shift(); next && !approve(...next); ) next = waiting.current.shift();
  }, [accepting, saved]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Kinora's changes, taken one after another. */
  const taking = useRef<Promise<unknown>>(Promise.resolve());
  /**
   * Kinora changed the saved motion in the helper, or you undid its changes there: shows the motion
   * as it is now, and puts the change in `history` as one step of its own. A change of Kinora's
   * (`made`) is made on the motion as the change before it left it, the same way the helper made it
   * on the file, so two that land together are two undo steps, in order. `after` is the file as the
   * helper gave it; without either the file is read. Your own saves on their way land first, so the
   * file read holds them; `after`, made before they landed, may not, so then it is read again too.
   * When one was refused, the file shows first, so the change is never made on an edit that isn't in it.
   */
  const took = ({ after, made }: { after?: MotionFile; made?: MadeMotion }) => {
    const given = unsent.current === 0 ? after : undefined;
    const next = taking.current.then(async () => {
      for (let landed; landed !== sending.current; ) await (landed = sending.current);
      // Called from the chat's news, which may hold an older copy of this function.
      const shown = latest.current;
      const base = shown ?? EMPTY_MOTION;
      // The file may have been read since Kinora's change went in: then it shows already, and before it is the motion without it.
      const back = made && undoChanges(base, made.steps, made.groups);
      const earlier = back?.clashes.length === 0 ? withChanges(base, back.changes) : null;
      const now = earlier ? base : (made && shown !== undefined && withChanges(base, changesOf(base, made.steps, made.groups))) || given || (await readSaved(route));
      if (!now) return;
      const before = earlier ?? base;
      if (shown !== undefined && changesBetween(before, now).length > 0) {
        history.record("motion", before, now, { alone: true });
        changed(before, now);
      }
      latest.current = now;
      setSaved(now);
    });
    taking.current = next.catch(() => undefined);
    return next;
  };

  const accept = async () => {
    if (!draft) return;
    setAccepting(true);
    const before = saved;
    try {
      const after = await post(before ?? null, { accept: draft.fromProposal });
      setSaved(after);
      // Undo takes it back, through the same path as any change.
      history.record("motion", before ?? EMPTY_MOTION, after, { alone: true });
      changed(before ?? EMPTY_MOTION, after);
    } catch (failure) {
      toast.error((failure as Error).message, { id: SAVE_FAILED });
      waiting.current.splice(0);
      readAgain();
    } finally {
      setAccepting(false);
    }
  };
  return { motion: draft ?? saved ?? null, draft: draft !== null, saved, accept, accepting, change, approve, took, canApprove: canEdit && saved !== undefined, canChange: canEdit && !draft && !!saved };
}

export type MotionState = ReturnType<typeof useMotion>;
