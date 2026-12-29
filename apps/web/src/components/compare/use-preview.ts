import { RevisionsCompared, type UpdateAnswers, UpdatePreview } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";

/** What the page shows: what the module becomes on a newer file, with questions, or two files only to look at. */
export type Preview = UpdatePreview | RevisionsCompared;
type Answered = { answers: UpdateAnswers; preview?: Preview; error?: string };

/**
 * What the module becomes on the newer file `to` with these `answers`, or, with another file to look at (`from`), what changed from that one to `to`. While a changed answer is worked out,
 * the last preview stays (`asking`). `first` is the first one, which never changes: what became of each part
 * doesn't hang on an answer, so the 3D view has no need to start again.
 */
export function usePreview(workspaceId: string, moduleId: string, to: string, answers: UpdateAnswers, from?: string) {
  const [first, setFirst] = useState<Preview>();
  const [answered, setAnswered] = useState<Answered>();
  useEffect(() => {
    // A newer answer takes the place of one still on its way.
    const cancel = new AbortController();
    const asked: Promise<Preview> = !from
      ? api.post(moduleApi(workspaceId, moduleId, `revisions/${to}/update/preview`), UpdatePreview, { answers }, cancel.signal)
      : api.get(`${moduleApi(workspaceId, moduleId, `revisions/${from}/compare`)}?to=${to}`, RevisionsCompared, cancel.signal);
    asked.then(
      (preview) => {
        setFirst((was) => was ?? preview);
        setAnswered({ answers, preview });
      },
      (failure: Error) => !cancel.signal.aborted && setAnswered((was) => ({ answers, preview: was?.preview, error: failure.message })),
    );
    return () => cancel.abort();
  }, [workspaceId, moduleId, from, to, answers]);
  return { first, preview: answered?.preview, error: answered?.error, asking: answered?.answers !== answers };
}
