import { sameContents } from "@kinemate/schema";
import { useMemo, useState } from "react";
import { without } from "@/lib/without";

/**
 * Changes to the same choices this close together, in ms, are one step: a slider you drag, or a
 * colour you pick. The same pause as the look waits before it saves, so each save is one step.
 */
const ONE_STEP_WITHIN = 400;
/** Changes to different choices this close together, in ms, come from one action, such as a reset of several at once. */
const ONE_ACTION_WITHIN = 50;
/** How many steps back you can go. */
const MOST_STEPS = 100;

/**
 * One step back: each group of choices it changed, such as "light", with what it held before and
 * after, and when it last changed. A `personal` step changed only what you see, such as the parts you
 * hid, so it undoes also while you aren't building.
 */
type Step = { changes: Record<string, { before: unknown; after: unknown }>; at: number; alone?: boolean; personal?: boolean };
/** What each group holds now, only for those that came to hold something by no step (see `found`). */
type Now = Record<string, unknown>;

/** Whether each group `step` changed holds what it held `when`: "after" to undo the step, "before" to redo it. */
const stands = (step: Step, when: "before" | "after", now: Now) => Object.entries(step.changes).every(([name, change]) => !(name in now) || sameContents(now[name], change[when]));
/** `now` once each group in `changes` holds what it held `when`. */
const moved = (now: Now, changes: Step["changes"], when: "before" | "after"): Now => Object.fromEntries(Object.entries(now).map(([name, value]) => [name, name in changes ? changes[name]![when] : value]));

/** Undo and redo for the changes you make on the stage, such as the look. */
export type History = ReturnType<typeof useHistory>;

/**
 * The changes you made on this page, to step back and forward through. Each group of choices says
 * how to put a value back with `follow`, and tells each change with `record`. While `canEdit` is
 * false only the personal steps undo and redo: the others would change the module. A step that changed
 * the group `held` waits too, such as the tour's while a change of Kinora's to it waits for your answer.
 *
 * A step holds whole groups, so it is made only while each of them holds what the step left there: it
 * never puts an old group over what came since. Undo and redo pass over the steps that don't stand.
 */
export function useHistory(canEdit: boolean, held?: string) {
  const [apply] = useState(() => new Map<string, (value: unknown) => void>());
  /** `made` counts every change, undo and redo, also one that joins the step before. */
  const [{ done, undone, made, now }, setSteps] = useState<{ done: Step[]; undone: Step[]; made: number; now: Now }>({ done: [], undone: [], made: 0, now: {} });

  /**
   * Tells one change. An `alone` change, such as a step you add, is always a step of its own, however
   * quick. A `personal` one changes only what you see, and never joins one that changes the module.
   */
  function record(name: string, before: unknown, after: unknown, { alone = false, personal = false } = {}) {
    const at = Date.now();
    const changes = { [name]: { before, after } };
    setSteps(({ done, made, now }) => {
      const last = done.at(-1);
      const near = last && (at - last.at < ONE_ACTION_WITHIN || (name in last.changes && at - last.at < ONE_STEP_WITHIN));
      const joins = near && !alone && !last.alone && Boolean(last.personal) === personal && stands(last, "after", now);
      const next = { undone: [], made: made + 1, now: moved(now, changes, "after") };
      if (!joins) return { ...next, done: [...done.slice(1 - MOST_STEPS), { changes, at, alone, personal }] };
      const kept = last.changes[name]?.before ?? before;
      return { ...next, done: [...done.slice(0, -1), { changes: { ...last.changes, [name]: { before: kept, after } }, at, personal }] };
    });
  }

  /** Tells what `name` holds when it came to that by no step, such as after a refused save or along with another group: the steps that don't fit it wait until it holds again what they left. */
  function found(name: string, value: unknown) {
    setSteps((steps) => {
      const { done, undone } = steps;
      const now = { ...steps.now, [name]: value };
      const [last, next] = [done.at(-1), undone.at(-1)];
      // What was refused never happened: an undo is there to undo again, and a change or a redo to redo.
      if (next && name in next.changes && stands(next, "after", now)) return { ...steps, now, done: [...done, next], undone: undone.slice(0, -1) };
      if (last && name in last.changes && stands(last, "before", now)) return { ...steps, now, done: done.slice(0, -1), undone: [...undone, { ...last, at: 0 }] };
      return { ...steps, now };
    });
  }

  /** Someone else saved `name`: every step that changed it goes, as none of them knows their work. */
  function forget(name: string) {
    const others = (steps: Step[]) => steps.filter((step) => !(name in step.changes));
    setSteps(({ done, undone, made, now }) => ({ done: others(done), undone: others(undone), made, now: without(now, name) }));
  }

  /** The module was put on another version, STEP file or rewind: every step that changed it goes. What you only see yourself stays. */
  function forgetModule() {
    const personal = (steps: Step[]) => steps.filter((step) => step.personal);
    setSteps(({ done, undone, made }) => ({ done: personal(done), undone: personal(undone), made, now: {} }));
  }

  const back = useMemo(() => done.findLast((step) => stands(step, "after", now)), [done, now]);
  const forth = useMemo(() => undone.findLast((step) => stands(step, "before", now)), [undone, now]);

  const allowed = (step: Step | undefined): step is Step => step !== undefined && (canEdit || Boolean(step.personal)) && !(held !== undefined && held in step.changes);

  /** Puts each choice `step` changed back to what it held `when`. */
  const put = (step: Step, when: "before" | "after") => {
    for (const [name, change] of Object.entries(step.changes)) apply.get(name)?.(change[when]);
  };

  function undo() {
    if (!allowed(back)) return;
    // The steps first: a choice put back may tell what else it changed (see `found`).
    setSteps({ done: done.filter((step) => step !== back), undone: [...undone, { ...back, at: 0 }], made: made + 1, now: moved(now, back.changes, "before") });
    put(back, "before");
  }

  function redo() {
    if (!allowed(forth)) return;
    setSteps({ done: [...done, forth], undone: undone.filter((step) => step !== forth), made: made + 1, now: moved(now, forth.changes, "after") });
    put(forth, "after");
  }

  return {
    /** Changes whenever a change is made, undone or redone. */
    mark: made,
    canUndo: allowed(back),
    canRedo: allowed(forth),
    undo,
    redo,
    record,
    found,
    forget,
    forgetModule,
    /** How `name` puts a value back, without counting as a new change. */
    follow: (name: string, put: (value: unknown) => void) => void apply.set(name, put),
  };
}
