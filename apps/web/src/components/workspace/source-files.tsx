"use client";

import { type ModuleJob, RevisionRow } from "@kinemate/schema";
import { t } from "@kinemate/words";
import Link from "next/link";
import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { UploadIcon } from "@/components/icons/upload";
import { ProgressBar } from "@/components/progress-bar";
import { XIcon } from "@/components/icons/x";
import { SectionCard } from "@/components/section-card";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { compareFilesHref, compareHref, moduleApi } from "@/lib/hrefs";
import { fileSize } from "@/lib/file-size";
import { importStep, isStepFile } from "@/lib/import-step";
import { onVersionsChanged } from "@/lib/module-signals";
import { waitingFile } from "@/lib/waiting-file";
import { useBuilder } from "@/components/builder-state";
import { isProcessed } from "@/components/machine/processed";
import { buttonVariants } from "@/components/ui/button";
import { ProcessingCard } from "./processing-card";
import { madeBy, RecordList, RecordRow } from "./record-row";
import { RevisionStatus } from "./revision-status";
import { WaitingFile } from "./waiting-file";
import { isLive, revisionJob, useModuleJobs } from "./use-module-jobs";

/** An import on its way: the file, how much has gone (0 to 1), and how to cancel it. */
type Importing = { name: string; sent: number; cancel: AbortController };

/** How another part of the page imports a STEP file: with a file it was given, or by opening the file picker. */
export type StepImporter = { importFile: (file: File) => void; pick: () => void };

/**
 * The module's STEP files: the Import STEP button, the import in progress, the processing card while
 * a job runs, and every revision, newest first, each with how far its processing is. The page holds
 * the revisions, because the preview beside this card shows them too.
 */
export function SourceFiles({
  workspaceId,
  moduleId,
  revisions,
  onRevisions,
  ref,
}: {
  workspaceId: string;
  moduleId: string;
  revisions: RevisionRow[] | undefined;
  onRevisions: (revisions: RevisionRow[]) => void;
  ref?: Ref<StepImporter>;
}) {
  const path = moduleApi(workspaceId, moduleId, "revisions");
  const { canEdit } = useBuilder();
  const [importing, setImporting] = useState<Importing>();
  const picker = useRef<HTMLInputElement>(null);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(RevisionRow)).then(onRevisions, () => undefined);
  // Someone on another computer may import too, so read again whenever this tab comes back.
  useReadWhileShown(read);
  // Bringing back a version can put the module on another revision.
  const again = useEffectEvent(() => void read());
  useEffect(() => onVersionsChanged(again), []);
  // A job that leaves the list has finished, so its revision has new results to show. A quick job can
  // also start and end between two reads of the list. So while a result is missing and nothing makes
  // it, look for it at each read.
  const seen = useRef("");
  const { jobs, busy, start, cancel, read: readJobs } = useModuleJobs(workspaceId, moduleId, (list: ModuleJob[]) => {
    const ids = list.map((job) => `${job.id}:${job.state}`).join();
    const missing = !list.some(isLive) && revisions?.some((revision) => !revision.parts || !revision.model);
    if (ids !== seen.current || missing) void read();
    seen.current = ids;
  });
  const running = jobs.find(isLive);
  const used = revisions?.find(({ current }) => current);
  const on = used?.id;
  const waiting = revisions && waitingFile(revisions, on);

  async function importFile(file: File) {
    if (importing) return;
    if (!isStepFile(file.name)) {
      toast.error(t("machine.notStep"));
      return;
    }
    const cancel = new AbortController();
    setImporting({ name: file.name, sent: 0, cancel });
    try {
      const onProgress = (sent: number) => setImporting((current) => current && { ...current, sent });
      const result = await importStep(workspaceId, moduleId, file, { onProgress, signal: cancel.signal });
      if (result.kind === "same") toast(t("workspace.files.same", { revision: result.revision.id }));
      else if (result.revision.waits && on) toast.success(t("compare.imported", { revision: result.revision.id, current: on }));
      else toast.success(t("workspace.files.imported", { revision: result.revision.id }));
      // The import queued the scan and the processing, so show them at once.
      void read();
      void readJobs();
    } catch (failure) {
      if (cancel.signal.aborted) toast(t("workspace.files.cancelled"));
      else toast.error(failure instanceof ApiError ? failure.message : t("workspace.files.failed"));
    } finally {
      setImporting(undefined);
    }
  }

  useImperativeHandle(ref, () => ({ importFile: (file) => void importFile(file), pick: () => picker.current?.click() }));

  return (
    <SectionCard
      titleId="source-files-title"
      title={t("workspace.files.title")}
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
            {t("workspace.files.import")}
          </ActionButton>
        </>
      }
    >
      {importing && <ImportProgress importing={importing} />}
      {running && <ProcessingCard job={running} canCancel={canEdit} busy={busy} onCancel={() => cancel(running.id)} className="border-b border-border/50" />}
      {!(importing && revisions?.length === 0) && (
        <RecordList
          label={t("workspace.files.list")}
          items={revisions}
          empty={{ id: "rev01", title: t("machine.noStepFile"), detail: t("workspace.files.first", { revision: "rev01" }) }}
          row={(revision, latest) => (
            <RecordRow
              id={revision.id}
              title={revision.fileName}
              detail={`${fileSize(revision.bytes)} · ${madeBy(revision.importedBy, revision.importedAt)}`}
              latest={latest && !waiting}
              inUse={waiting ? revision.current : undefined}
              action={
                // A file that waits is for the update, so it is the main button. Any other one is only to look at.
                revision === waiting && isProcessed(revision) ? (
                  <Link href={compareHref(workspaceId, moduleId)} className={buttonVariants({ size: "sm" })}>
                    <span>{t("compare.open")}</span>
                  </Link>
                ) : (
                  used && isProcessed(used) && revision !== used && isProcessed(revision) && (
                    <Link href={compareFilesHref(workspaceId, moduleId, revision.id, used.id)} aria-label={t("compare.pair", { from: revision.id, to: used.id })} className={buttonVariants({ variant: "raised", size: "sm" })}>
                      <span>{t("compare.open")}</span>
                    </Link>
                  )
                )
              }
              below={
                revision === waiting && isProcessed(revision) ? (
                  <WaitingFile workspaceId={workspaceId} moduleId={moduleId} revision={revision.id} />
                ) : (
                  <RevisionStatus revision={revision} job={revisionJob(jobs, revision.id)} canEdit={canEdit} busy={busy} onStart={(kind) => start(kind, revision.id)} onCancel={cancel} />
                )
              }
            />
          )}
        />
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
          <span className="text-xs text-muted-foreground tabular-nums">{sent < 1 ? t("workspace.files.uploading", { percent }) : t("workspace.files.saving")}</span>
        </span>
        <ActionButton icon={XIcon} variant="quiet" size="sm" className="-mr-2.5" onClick={() => cancel.abort()} disabled={sent >= 1}>
          {t("common.cancel")}
        </ActionButton>
      </div>
      <ProgressBar label={t("workspace.files.importing", { file: name })} value={sent} />
    </div>
  );
}

