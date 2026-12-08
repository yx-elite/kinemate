"use client";

import type { JobKind, ModuleJob, RevisionRow } from "@kinemate/schema";
import { Button } from "@/components/ui/button";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { StatusDot } from "@/components/status-dot";
import { isLive } from "./use-module-jobs";
import { jobTitle, STEP_WORDS, stepDetail } from "./processing-card";

/**
 * One line under a revision: how far processing is, what it made, or why it stopped. The builder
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
    const step = job.step ? STEP_WORDS[job.step] : job.state === "waiting" ? "Waiting its turn" : "Starting";
    const detail = stepDetail(job);
    const text = job.elsewhere ? `${jobTitle(job)} · ${step}` : ["Processing", step, detail].filter(Boolean).join(" · ");
    return (
      <Line dot={<StatusDot state="busy">{text}</StatusDot>}>{!job.elsewhere && button("Cancel", () => onCancel(job.id))}</Line>
    );
  }
  if (revision.parts && revision.model) {
    const { placed, skipped } = revision.parts;
    const text = [`Ready · ${placed.toLocaleString()} parts`, `3D file ${megabytes(revision.model.bytes)}`, skipped > 0 && `${skipped.toLocaleString()} with no solid shape left out`]
      .filter(Boolean)
      .join(" · ");
    return <Line dot={<StatusDot state="ok">{text}</StatusDot>} />;
  }
  if (job?.state === "failed" && job.error) {
    const { message, log } = job.error;
    return (
      <Line dot={<StatusDot state="bad">{message}</StatusDot>}>
        {log.length > 0 && (
          <AppDialog
            wide
            trigger={
              <Button variant="quiet" size="sm" className="-my-1">
                Details
              </Button>
            }
          >
            {() => (
              <>
                <DialogHeading title={`Details for ${revision.id}`} description="The last lines the geometry worker wrote. Send them to the Kinemate team if this happens again." />
                <pre className="field max-h-80 overflow-auto p-3 font-mono text-xs whitespace-pre-wrap">{log.join("\n")}</pre>
              </>
            )}
          </AppDialog>
        )}
        {button("Try again", () => onStart(job.kind))}
      </Line>
    );
  }
  return <Line dot={<StatusDot state="empty">Not processed</StatusDot>}>{button("Process", () => onStart("process"))}</Line>;
}

/** "4.1 MB": a file's size for people. */
const megabytes = (bytes: number) => `${(bytes / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;

function Line({ dot, children }: { dot: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div role="status" className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground [&>span:first-child]:min-w-0 [&>span:first-child]:whitespace-normal">
      {dot}
      {children}
    </div>
  );
}
