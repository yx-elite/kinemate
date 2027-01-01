"use client";

import { acceptSteps, applyChanges, changeCycles, changedCycles, changesBetween, changesOf, cycleOf, type CyclesChange, cyclesOf, draftIn, editStep, EMPTY_MOTION, FIRST_CYCLE, type MotionChange, MotionFile, type MotionStep, motionStamp, newestFor, problemsOf, type ProposalListed, putCycle, SavedMotion, savesBetween, type Tours, undoChanges } from "@kinemate/schema";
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
import { useUnsent } from "@/hooks/use-unsent";
import type { MadeMotion } from "./kinora-act";

const Saved = SavedMotion.nullable();

/** The one message for saves that failed together. */
const SAVE_FAILED = "motion-save-failed";

/** Reads the module's whole motion.json from `route`: undefined when it can't be read. */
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

/** What the changes of one cycle of a motion.json need to know of it, and of the page that shows it. */
type Input = {
  /** The cycle that is open: without it, and when it is gone, the one that was the main one then. */
  cycle?: string;
  /** Opens a cycle, such as the one an undo changed. */
  onOpen?: (cycle: string) => void;
  /** The name an approval keeps. */
  you?: string;
  /** A saved version: its motion, read-only. */
  version?: string;
  /**
   * Hears each change of one `cycle` of the saved motion this window makes, so the tours' cameras go along: yours and
   * Kinora's, every undo and redo, and a refused save, which goes back. `drafted` says that a draft of Kinora's shows
   * before it or after it, as when you accept one, or undo that.
   */
  onChange?: (was: MotionFile, now: MotionFile, drafted: boolean, cycle: string) => void;
  /** The tours of a cycle, as the page has them: they go with it when you delete it. */
  toursOf?: (cycle: string) => Tours | undefined;
  /** Hears the tours a deleted cycle came back with: a page that was read again since knows them no more. */
  onToursBack?: (cycle: string, tours: Tours) => void;
};

/** Whether two motion.json differ in their cycles or in what moves. */
const differ = (one: SavedMotion, other: SavedMotion) => {
  const { list, cycles } = savesBetween(one, other);
  return list.length + cycles.length > 0;
};

/**
 * The module's motion as the timeline shows it. `whole` is motion.json with every cycle, null before anything was
 * accepted and undefined until read, and `saved` its open cycle. While the newest proposal for that cycle is not the one you took whole, the
 * motion it would make plays instead (`draft`, see `mergeProposal`), and `accept` saves all of it. `approve` approves steps, or takes their approval away; approving a step of the
 * draft first takes it into motion.json, so you can accept a draft step by step.
 *
 * `change` is the one path for every edit to the open cycle, and `changeList` for the list of cycles: it shows the change at once, saves
 * it, and puts it in `history`, whose undo and redo come back through the same path and open the cycle they change. An edit of
 * yours to an approved step's time, profile or travel takes its approval away (`editStep`). A
 * change that doesn't fit, such as a loop, is refused here before anything is sent. Only in the
 * window that builds.
 *
 * Every save names the cycle as it was made on, and the helper refuses one made on an older copy, such
 * as after another window of yours built here. The file is read again when the tab shows, when this
 * window starts or stops building, when the builder changed the module while you watch, and after a
 * save failed.
 */
export function useMotion(workspaceId: string, moduleId: string, proposals: readonly ProposalListed[], canEdit: boolean, history: History, { cycle, onOpen, you = t("machine.builder.you"), version, onChange, toursOf, onToursBack }: Input = {}) {
  const route = moduleApi(workspaceId, moduleId, "motion");
  const wholeRoute = moduleApi(workspaceId, moduleId, "cycles");
  const readRoute = version ? `${wholeRoute}?version=${version}` : wholeRoute;
  const [whole, setWhole] = useState<SavedMotion | null>();
  const latest = useRef(whole);
  const known = useRef(proposals);
  useEffect(() => {
    latest.current = whole;
    known.current = proposals;
  });
  const main = cyclesOf(whole ?? null)[0]?.id ?? FIRST_CYCLE;
  // The one you see stays open when another cycle becomes the main one, also while you never picked one.
  const [seen, setSeen] = useState<string>();
  const asked = cycle ?? seen;
  const open = whole === undefined || (whole && asked !== undefined && cycleOf(whole, asked)) ? (asked ?? main) : main;
  if (whole !== undefined && seen !== open) setSeen(open);
  const saved = useMemo(() => whole && cycleOf(whole, open)!, [whole, open]);
  const newest = newestFor(proposals, open);
  const draft = useMemo(() => (whole === undefined ? null : draftIn(whole, open, newest)), [whole, open, newest]);
  /** The saved motion `was` became `now`. */
  const changed = (was: SavedMotion, now: SavedMotion) => {
    for (const { id, ...one } of changedCycles(was, now)) onChange?.(one.was, one.now, [was, now].some((motion) => draftIn(motion, id, newestFor(known.current, id)) !== null), id);
  };

  /** Saves run one after another, in the order they were made. `unsent` counts those not answered yet. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const unsent = useRef(0);
  /** The saves that wait for the one before them, each with the motion it was made on and what it makes of it. */
  const waiting = useRef<{ on: SavedMotion; next: SavedMotion }[]>([]);
  const last = useUnsent(wholeRoute);
  /** The tours of each cycle that went, as they were then: they come back with it. */
  const wentWith = useRef(new Map<string, Tours | undefined>());
  /** What makes `on` into `next` in one save, whatever it changes. A cycle that comes back brings the tours that went with it. */
  const between = (on: SavedMotion, next: SavedMotion) => {
    const { list, cycles } = savesBetween(on, next);
    return { window: windowId(), changes: list.map((one) => (one.change === "add" && !one.tours ? { ...one, tours: wentWith.current.get(one.cycle.id) } : one)), cycles: cycles.map(({ id, on, changes }) => ({ cycle: id, on: motionStamp(on), changes })) };
  };
  /** What a closing window sends: all that waits, as one save made on what the save on its way leaves. */
  const holdWaiting = () => {
    const [first] = waiting.current;
    const save = first && between(first.on, waiting.current.at(-1)!.next);
    if (save && save.changes.length + save.cycles.length > 0) last.holds(save);
    else last.clear();
  };
  /** Sends the save that makes `on` into `next` in its turn. */
  const send = <T,>(on: SavedMotion, next: SavedMotion, post: () => Promise<T>) => {
    unsent.current += 1;
    const save = { on, next };
    waiting.current.push(save);
    holdWaiting();
    const start = () => {
      waiting.current = waiting.current.filter((other) => other !== save);
      holdWaiting();
      return post();
    };
    const sent = sending.current.then(start).finally(() => (unsent.current -= 1));
    sending.current = sent.catch(() => undefined);
    return sent;
  };
  /** Saves a change of the open cycle of `base`, made on that cycle as it was there. The answer is the whole file only while the module has one cycle. */
  const postOpen = (base: SavedMotion, body: object) => () =>
    api.post(route, MotionFile, { window: windowId(), on: motionStamp(cycleOf(base, open)!), ...(base.format === 2 && { cycle: open }), ...body }).then((after) => (base.format === 2 ? undefined : after));
  useLandsBeforeVersion(() => sending.current);
  /** Whether a save failed since the file was last shown as it is: the motion shown may hold that save's change. */
  const failed = useRef(false);
  const show = (found: SavedMotion | null) => {
    const [shown, now] = [latest.current ?? EMPTY_MOTION, found ?? EMPTY_MOTION];
    if (latest.current !== undefined && differ(shown, now)) {
      // With no save of yours refused, someone else changed it: your steps don't know their work.
      if (!failed.current) history.forget("motion");
      history.found("motion", now);
      if (failed.current) changed(shown, now);
    }
    failed.current = false;
    latest.current = found;
    setWhole(found);
  };
  /**
   * Reads the file again in turn with the saves, so a save made before the read lands first. A save
   * made after it shows the file with its own answer. Nothing shows once `live` says no.
   */
  const readAgain = (live = () => true) => {
    sending.current = sending.current.then(() => readSaved(readRoute)).then((found) => found !== undefined && unsent.current === 0 && live() && show(found));
  };
  // Read again when a new proposal comes, as a teammate may have accepted it, when this window starts
  // or stops building, when the tab shows, and when the builder changed the module while you watch:
  // another window may have changed the file meanwhile. A saved version never changes.
  const newestId = proposals[0]?.id;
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
  }, [readRoute, newestId, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Shows the saved motion `base` as `next` at once, and saves it with `post`, which may answer with the whole file. */
  const save = (base: SavedMotion, next: SavedMotion, post: () => Promise<SavedMotion | undefined>) => {
    changed(base, next);
    for (const { id } of cyclesOf(base)) if (!cycleOf(next, id)) wentWith.current.set(id, toursOf?.(id));
    for (const { id } of cyclesOf(next)) {
      const tours = cycleOf(base, id) ? undefined : wentWith.current.get(id);
      if (tours) onToursBack?.(id, tours);
    }
    latest.current = next;
    setWhole(next);
    send(base, next, post).then(
      // Once a save failed, the last save's answer shows the file: it holds every save before it.
      (after) => failed.current && unsent.current === 0 && (after ? show(after) : readAgain()),
      (failure: Error) => {
        // The saves made on top of a refused one are refused too: one message says it for all.
        toast.error(failure.message, { id: SAVE_FAILED });
        failed.current = true;
        readAgain();
      },
    );
  };
  /** `motion` as it goes in the file, or undefined with a message when it doesn't fit, such as steps in a loop, or a group taken away that another cycle moves. */
  const fits = (motion: () => SavedMotion | undefined): SavedMotion | undefined => {
    try {
      const checked = SavedMotion.safeParse(motion());
      if (checked.success) return checked.data;
      toast.error(told(problemsOf(checked.error)));
    } catch (failure) {
      toast.error((failure as Error).message);
    }
    return undefined;
  };

  /**
   * Makes `changes` to the open cycle, and keeps them for undo. Gives whether they fit.
   * A step added or removed, and an approval, is one undo step of its own, however quick the next change.
   */
  const change = (changes: readonly MotionChange[], alone = false): boolean => {
    if (whole === undefined || !canEdit || changes.length === 0) return false;
    const base = whole ?? EMPTY_MOTION;
    const own = saved ?? EMPTY_MOTION;
    const made = changes.map((one) => (one.change === "step" ? { ...one, step: editStep(own.steps.find((step) => step.id === one.step.id), one.step) } : one));
    const next = fits(() => putCycle(base, open, applyChanges(own, made)));
    if (!next) return false;
    history.record("motion", base, next, { alone: alone || made.some((one) => one.change === "add" || one.change === "remove") });
    save(base, next, postOpen(base, { changes: made }));
    return true;
  };
  /** Changes the list of cycles, as one undo step, and opens `opens`. Gives whether it fits. */
  const changeList = (changes: readonly CyclesChange[], opens?: string): boolean => {
    if (whole === undefined || !canEdit || changes.length === 0) return false;
    const base = whole ?? EMPTY_MOTION;
    const next = fits(() => changeCycles(base, changes));
    if (!next) return false;
    history.record("motion", base, next, { alone: true });
    save(base, next, () => api.post(wholeRoute, SavedMotion, { window: windowId(), changes }));
    if (opens !== undefined) onOpen?.(opens);
    return true;
  };
  /** Puts the whole motion back to what it was, as an undo or a redo does: exactly that, approvals too. */
  const putBack = (to: SavedMotion) => {
    const base = whole ?? EMPTY_MOTION;
    if (whole === undefined || !canEdit) return;
    const { list, cycles } = savesBetween(base, to);
    if (list.length + cycles.length === 0) return;
    const body = between(base, to);
    save(base, to, () => api.post(wholeRoute, SavedMotion, body));
    const seen = list.find((one) => one.change === "add")?.cycle.id ?? cycles[0]?.id;
    if (seen !== undefined && seen !== open) onOpen?.(seen);
  };
  // Undo and redo put the motion back through the same path, as the changes between the two.
  useEffect(() => history.follow("motion", (value) => putBack(value as SavedMotion)));

  /**
   * Approves the steps `ids`, or takes their approval away. A step that is approved already keeps who
   * approved it, and when. A step of the draft that isn't saved as it shows is taken into motion.json
   * first, approved.
   */
  const approve = (ids: readonly string[], on: boolean): boolean => {
    if (whole === undefined) return false;
    const base = saved ?? EMPTY_MOTION;
    const marked = (step: MotionStep): MotionStep => {
      if (!ids.includes(step.id) || (on && step.approved)) return step;
      return on ? { ...step, approved: { by: you, at: new Date().toISOString() } } : without(step, "approved");
    };
    const next = on && draft ? acceptSteps(saved ?? null, draft, ids, { by: you, at: new Date().toISOString() }) : { ...base, steps: base.steps.map(marked) };
    return change(changesBetween(base, next), true);
  };

  /** Kinora's changes, taken one after another. */
  const taking = useRef<Promise<unknown>>(Promise.resolve());
  /**
   * Kinora changed the cycle `cycle` of the saved motion in the helper, or you undid its changes there: shows the motion
   * as it is now, and puts the change in `history` as one step of its own. A change of Kinora's
   * (`made`) is made on the motion as the change before it left it, the same way the helper made it
   * on the file, so two that land together are two undo steps, in order. `after` is that cycle as the
   * helper gave it; without either the file is read. Your own saves on their way land first, so the
   * file read holds them; `after`, made before they landed, may not, so then it is read again too.
   * When one was refused, the file shows first, so the change is never made on an edit that isn't in it.
   */
  const took = ({ after, made, cycle: of = FIRST_CYCLE }: { after?: MotionFile; made?: MadeMotion; cycle?: string }) => {
    const given = unsent.current === 0 ? after : undefined;
    const next = taking.current.then(async () => {
      for (let landed; landed !== sending.current; ) await (landed = sending.current);
      // Called from the chat's news, which may hold an older copy of this function.
      const shown = latest.current;
      const base = shown ?? EMPTY_MOTION;
      const own = cycleOf(base, of);
      const having = (motion: MotionFile | null | undefined) => (motion && own ? putCycle(base, of, motion) : undefined);
      // The file may have been read since Kinora's change went in: then it shows already, and before it is the motion without it.
      const back = made && own && undoChanges(own, made.steps, made.groups);
      const earlier = back?.clashes.length === 0 ? having(withChanges(own!, back.changes)) : undefined;
      const now = earlier ? base : (made && own && shown !== undefined && having(withChanges(own, changesOf(own, made.steps, made.groups)))) || having(given) || (await readSaved(readRoute));
      if (!now) return;
      const before = earlier ?? base;
      if (shown !== undefined && differ(before, now)) {
        history.record("motion", before, now, { alone: true });
        changed(before, now);
      }
      latest.current = now;
      setWhole(now);
    });
    taking.current = next.catch(() => undefined);
    return next;
  };

  /** Takes the whole draft. The helper merges it the same way, so what you do next, such as approve a step, is made on it and saved after it. */
  const accept = () => {
    if (!draft) return;
    const base = whole ?? EMPTY_MOTION;
    const next = fits(() => putCycle(base, open, draft));
    if (!next) return;
    // Undo takes it back, through the same path as any change.
    history.record("motion", base, next, { alone: true });
    save(base, next, postOpen(base, { accept: draft.fromProposal }));
  };
  return {
    /** What plays: the draft, or the open cycle. */
    motion: draft ?? saved ?? null,
    draft: draft !== null,
    saved,
    /** motion.json with every cycle, and which of them is open. */
    whole,
    open,
    accept,
    change,
    changeList,
    approve,
    took,
    canApprove: canEdit && whole !== undefined,
    canChange: canEdit && !draft && !!saved,
  };
}

export type MotionState = ReturnType<typeof useMotion>;
