"use client";

import { ImportResult, type ModuleJob, RevisionRow } from "@kinemate/schema";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { UploadIcon } from "@/components/icons/upload";
import { ProgressBar } from "@/components/progress-bar";
import { XIcon } from "@/components/icons/x";
import { SectionCard } from "@/components/section-card";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { useBuilder } from "@/components/builder-state";
import { ProcessingCard } from "./processing-card";
import { madeBy, RecordRow } from "./record-row";
import { RevisionStatus } from "./revision-status";
import { isLive, revisionJob, useModuleJobs } from "./use-module-jobs";

/** An import on its way: the file, how much has gone (0 to 1), and how to cancel it. */
type Importing = { name: string; sent: number; cancel: AbortController };

/**
 * The module's STEP files: the Import STEP button, the import in progress, the processing card while
 * a job runs, and every revision, newest first, each with how far its processing is.
 */
export function SourceFiles({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const path = moduleApi(workspaceId, moduleId, "revisions");
  const { canEdit } = useBuilder();
  const [revisions, setRevisions] = useState<RevisionRow[]>();
  const [importing, setImporting] = useState<Importing>();
  const picker = useRef<HTMLInputElement>(null);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(RevisionRow)).then(setRevisions, () => undefined);
  // Someone on another computer may import too, so read again whenever this tab comes back.
  useReadWhileShown(read);
  // A job that leaves the list has finished, so its revision has new results to show.
  const seen = useRef("");
  const { jobs, busy, start, cancel, read: readJobs } = useModuleJobs(workspaceId, moduleId, (list: ModuleJob[]) => {
    const ids = list.map((job) => `${job.id}:${job.state}`).join();
    if (ids !== seen.current) void read();
    seen.current = ids;
  });
  const running = jobs.find(isLive);

  async function importFile(file: File) {
    const cancel = new AbortController();
    setImporting({ name: file.name, sent: 0, cancel });
    try {
      const query = new URLSearchParams({ window: windowId(), name: file.name });
      const onProgress = (sent: number) => setImporting((current) => current && { ...current, sent });
      const result = await api.upload(`${path}?${query}`, ImportResult, file, { onProgress, signal: cancel.signal });
      if (result.kind === "same") toast(`Same file as ${result.revision.id}. Nothing new was saved.`);
      else toast.success(`Imported as ${result.revision.id}`);
      // The import queued the scan and the processing, so show them at once.
      void read();
      void readJobs();
    } catch (failure) {
      if (cancel.signal.aborted) toast("Import cancelled. Nothing was saved.");
      else toast.error(failure instanceof ApiError ? failure.message : "Kinemate couldn't import the file.");
    } finally {
      setImporting(undefined);
    }
  }

  return (
    <SectionCard
      titleId="source-files-title"
      title="Source files"
      description="Each STEP file you import is kept as a revision."
      actions={
        <>
          <input
            ref={picker}
            type="file"
            accept=".step,.stp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
          <ActionButton icon={UploadIcon} variant="raised" size="sm" disabled={importing !== undefined} onClick={() => picker.current?.click()}>
            Import STEP
          </ActionButton>
        </>
      }
    >
      {importing && <ImportProgress importing={importing} />}
      {running && <ProcessingCard job={running} canCancel={canEdit} busy={busy} onCancel={() => cancel(running.id)} className="border-b border-border/50" />}
      {revisions?.length === 0 && !importing && <p className="p-4 text-sm text-muted-foreground">No STEP file yet. Each import becomes a revision here, such as rev01.</p>}
      {revisions && revisions.length > 0 && (
        <ul aria-label="Revisions" className="divide-y divide-border/50">
          {revisions.map((revision, index) => (
            <RecordRow
              key={revision.id}
              id={revision.id}
              title={revision.fileName}
              detail={`${SIZE.format(revision.bytes / 1_000_000)} · ${madeBy(revision.importedBy, revision.importedAt)}`}
              latest={index === 0}
              below={
                <RevisionStatus
                  revision={revision}
                  job={revisionJob(jobs, revision.id)}
                  canEdit={canEdit}
                  busy={busy}
                  onStart={(kind) => start(kind, revision.id)}
                  onCancel={cancel}
                />
              }
            />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function ImportProgress({ importing: { name, sent, cancel } }: { importing: Importing }) {
  const percent = Math.floor(sent * 100);
  return (
    <div className="flex flex-col gap-2.5 border-b border-border/50 p-4">
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{sent < 1 ? `Uploading, ${percent} %` : "Saving…"}</span>
        </span>
        <ActionButton icon={XIcon} variant="quiet" size="sm" className="-mr-2.5" onClick={() => cancel.abort()} disabled={sent >= 1}>
          Cancel
        </ActionButton>
      </div>
      <ProgressBar label={`Importing ${name}`} value={sent} />
    </div>
  );
}

const SIZE = new Intl.NumberFormat(undefined, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
