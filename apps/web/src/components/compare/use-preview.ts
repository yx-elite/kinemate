import { type UpdateAnswers, UpdatePreview } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";

type Answered = { answers: UpdateAnswers; preview?: UpdatePreview; error?: string };

/**
 * What the module becomes on the newer file `to` with these `answers`. While a changed answer is worked out,
 * the last preview stays (`asking`). `first` is the first one, which never changes: what became of each part
 * doesn't hang on an answer, so the 3D view has no need to start again.
 */
export function usePreview(workspaceId: string, moduleId: string, to: string, answers: UpdateAnswers) {
  const [first, setFirst] = useState<UpdatePreview>();
  const [answered, setAnswered] = useState<Answered>();
  useEffect(() => {
    // A newer answer takes the place of one still on its way.
    const cancel = new AbortController();
    api.post(moduleApi(workspaceId, moduleId, `revisions/${to}/update/preview`), UpdatePreview, { answers }, cancel.signal).then(
      (preview) => {
        setFirst((was) => was ?? preview);
        setAnswered({ answers, preview });
      },
      (failure: Error) => !cancel.signal.aborted && setAnswered((was) => ({ answers, preview: was?.preview, error: failure.message })),
    );
    return () => cancel.abort();
  }, [workspaceId, moduleId, to, answers]);
  return { first, preview: answered?.preview, error: answered?.error, asking: answered?.answers !== answers };
}
