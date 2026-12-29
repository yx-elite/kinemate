"use client";

import { t } from "@kinemate/words";
import { usePreview } from "@/components/compare/use-preview";
import { StatusDot } from "@/components/status-dot";

/** Nothing is answered yet. One value, so the question is asked once. */
const NO_ANSWERS = {};

/** Under a newer STEP file that waits: what an update to it asks and how much of the motion it keeps. Nothing until the two files are compared, or when they can't be. */
export function WaitingFile({ workspaceId, moduleId, revision }: { workspaceId: string; moduleId: string; revision: string }) {
  const { preview } = usePreview(workspaceId, moduleId, revision, NO_ANSWERS);
  if (!preview || !("questions" in preview)) return <div className="h-6" />;
  const { questions, carried } = preview;
  const kept = t("compare.row.carries", { count: carried });
  return (
    <div className="flex min-h-6 items-center text-xs text-muted-foreground tabular-nums">
      <StatusDot state={questions.length > 0 ? "busy" : "ok"}>{questions.length > 0 ? [t("compare.row.toCheck", { count: questions.length }), kept].join(t("common.comma")) : kept}</StatusDot>
    </div>
  );
}
