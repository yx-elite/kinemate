import { useState } from "react";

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

/** Undo and redo for the changes you make on the stage, such as the look. */
export type History = ReturnType<typeof useHistory>;

/**
 * The changes you made on this page, to step back and forward through. Each group of choices says
 * how to put a value back with `follow`, and tells each change with `record`. While `canEdit` is
 * false only the personal steps undo and redo: the others would change the module. A step that changed
 * the group `held` waits too, such as the tour's while a change of Kinora's to it waits for your answer.
 */
export function useHistory(canEdit: boolean, held?: string) {
  const [apply] = useState(() => new Map<string, (value: unknown) => void>());
  /** `made` counts every change, undo and redo, also one that joins the step before. */
  const [{ done, undone, made }, setSteps] = useState<{ done: Step[]; undone: Step[]; made: number }>({ done: [], undone: [], made: 0 });

  /**
   * Tells one change. An `alone` change, such as a step you add, is always a step of its own, however
   * quick. A `personal` one changes only what you see, and never joins one that changes the module.
   */
  function record(name: string, before: unknown, after: unknown, { alone = false, personal = false } = {}) {
    const at = Date.now();
    setSteps(({ done, made }) => {
      const last = done.at(-1);
      const near = last && (at - last.at < ONE_ACTION_WITHIN || (name in last.changes && at - last.at < ONE_STEP_WITHIN));
      const joins = near && !alone && !last.alone && Boolean(last.personal) === personal;
      if (!joins) return { done: [...done.slice(1 - MOST_STEPS), { changes: { [name]: { before, after } }, at, alone, personal }], undone: [], made: made + 1 };
      const kept = last.changes[name]?.before ?? before;
      return { done: [...done.slice(0, -1), { changes: { ...last.changes, [name]: { before: kept, after } }, at, personal }], undone: [], made: made + 1 };
    });
  }

  const allowed = (step: Step | undefined): step is Step => step !== undefined && (canEdit || Boolean(step.personal)) && !(held !== undefined && held in step.changes);

  /** Puts each choice `step` changed back to what it held `when`. */
  const put = (step: Step, when: "before" | "after") => {
    for (const [name, change] of Object.entries(step.changes)) apply.get(name)?.(change[when]);
  };

  function undo() {
    const step = done.at(-1);
    if (!allowed(step)) return;
    put(step, "before");
    setSteps({ done: done.slice(0, -1), undone: [...undone, { ...step, at: 0 }], made: made + 1 });
  }

  function redo() {
    const step = undone.at(-1);
    if (!allowed(step)) return;
    put(step, "after");
    setSteps({ done: [...done, step], undone: undone.slice(0, -1), made: made + 1 });
  }

  return {
    /** Changes whenever a change is made, undone or redone. */
    mark: made,
    canUndo: allowed(done.at(-1)),
    canRedo: allowed(undone.at(-1)),
    undo,
    redo,
    record,
    /** How `name` puts a value back, without counting as a new change. */
    follow: (name: string, put: (value: unknown) => void) => void apply.set(name, put),
  };
}
