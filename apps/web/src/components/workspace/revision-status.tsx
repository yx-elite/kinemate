"use client";

import type { JobKind, ModuleJob, RevisionRow } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Button } from "@/components/ui/button";
import { ErrorDetails } from "@/components/error-details";
import { StatusDot } from "@/components/status-dot";
import { isLive } from "./use-module-jobs";
import { jobTitle, piecesLine, stepDetail, stepText } from "./processing-card";

/**
 * One line under a revision that isn't ready: how far processing is, or why it stopped. A
 * processed revision gets no line. The builder
 * also gets the one thing to do about it: Cancel, Try again (the job that failed) or Process. A
 * failure only shows while there is no result, so an old one never hides Ready.
 */
export function RevisionStatus({
  revision,
  job,
  canEdit,
  busy,
  onStart,
  onCancel,
}: {
  revision: RevisionRow;
  job: ModuleJob | undefined;
  canEdit: boolean;
  busy: boolean;
  onStart: (kind: JobKind) => void;
  onCancel: (id: string) => void;
}) {
  const button = (label: string, onClick: () => void) =>
    canEdit && (
      <Button variant="quiet" size="sm" className="-my-1" disabled={busy} onClick={onClick}>
        {label}
      </Button>
    );

  if (job && isLive(job)) {
    const step = job.step ? stepText(job.step) : t(job.state === "waiting" ? "workspace.processing.waiting" : "workspace.status.starting");
    const detail = stepDetail(job);
    const text = job.elsewhere ? `${jobTitle(job)} · ${step}` : [piecesLine(job) ?? t("workspace.status.processing"), step, detail].filter(Boolean).join(" · ");
    return (
      <Line dot={<StatusDot state="busy">{text}</StatusDot>}>{!job.elsewhere && button(t("common.cancel"), () => onCancel(job.id))}</Line>
    );
  }
  if (revision.parts && revision.model) {
    // Ready is what you expect, so it says nothing: the preview and the cards beside the list show it.
    return null;
  }
  if (job?.state === "failed" && job.error) {
    const { message, log } = job.error;
    return (
      <Line dot={<StatusDot state="bad" wraps>{message}</StatusDot>}>
        {log.length > 0 && <ErrorDetails title={t("workspace.status.details", { revision: revision.id })} message={message} lines={log} />}
        {button(t("common.tryAgain"), () => onStart(job.kind))}
      </Line>
    );
  }
  return <Line dot={<StatusDot state="empty">{t("workspace.status.notProcessed")}</StatusDot>}>{button(t("workspace.status.process"), () => onStart("process"))}</Line>;
}

function Line({ dot, children }: { dot: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div role="status" className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground [&>span:first-child]:min-w-0 [&>span:first-child]:whitespace-normal">
      {dot}
      {children}
    </div>
  );
}
