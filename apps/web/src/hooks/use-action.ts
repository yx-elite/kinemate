"use client";

import { useState, useTransition } from "react";

/**
 * Runs a helper call for a button or a dialog. While it runs, `pending` is true. A failure becomes
 * `error`, a message to show beside the control. The call may return a finishing step, such as
 * closing a dialog and opening a new page. That step runs as a transition, so the dialog closes
 * in the same moment the new page appears.
 */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function run(work: () => Promise<(() => void) | void>) {
    setError(undefined);
    startTransition(async () => {
      try {
        const finish = await work();
        if (finish) startTransition(finish);
      } catch (failure) {
        setError((failure as Error).message);
      }
    });
  }

  return { pending, error, run, clearError: () => setError(undefined) };
}
