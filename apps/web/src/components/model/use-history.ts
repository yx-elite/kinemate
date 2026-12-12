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

/** One step back: each group of choices it changed, such as "light", with what it held before and after, and when it last changed. */
type Step = { changes: Record<string, { before: unknown; after: unknown }>; at: number; alone?: boolean };

/** Undo and redo for the changes you make on the stage, such as the look. */
export type History = ReturnType<typeof useHistory>;

/**
 * The changes you made on this page, to step back and forward through. Each group of choices says
 * how to put a value back with `follow`, and tells each change with `record`.
 */
export function useHistory() {
  const [apply] = useState(() => new Map<string, (value: unknown) => void>());
  const [{ done, undone }, setSteps] = useState<{ done: Step[]; undone: Step[] }>({ done: [], undone: [] });

  /** Tells one change. An `alone` change, such as a step you add, is always a step of its own, however quick. */
  function record(name: string, before: unknown, after: unknown, alone = false) {
    const at = Date.now();
    setSteps(({ done }) => {
      const last = done.at(-1);
      const joins = last && !alone && !last.alone && (at - last.at < ONE_ACTION_WITHIN || (name in last.changes && at - last.at < ONE_STEP_WITHIN));
      if (!joins) return { done: [...done.slice(1 - MOST_STEPS), { changes: { [name]: { before, after } }, at, alone }], undone: [] };
      const kept = last.changes[name]?.before ?? before;
      return { done: [...done.slice(0, -1), { changes: { ...last.changes, [name]: { before: kept, after } }, at }], undone: [] };
    });
  }

  /** Puts each choice `step` changed back to what it held `when`. */
  const put = (step: Step, when: "before" | "after") => {
    for (const [name, change] of Object.entries(step.changes)) apply.get(name)?.(change[when]);
  };

  function undo() {
    const step = done.at(-1);
    if (!step) return;
    put(step, "before");
    setSteps({ done: done.slice(0, -1), undone: [...undone, { ...step, at: 0 }] });
  }

  function redo() {
    const step = undone.at(-1);
    if (!step) return;
    put(step, "after");
    setSteps({ done: [...done, step], undone: undone.slice(0, -1) });
  }

  return {
    canUndo: done.length > 0,
    canRedo: undone.length > 0,
    undo,
    redo,
    record,
    /** How `name` puts a value back, without counting as a new change. */
    follow: (name: string, put: (value: unknown) => void) => void apply.set(name, put),
  };
}
