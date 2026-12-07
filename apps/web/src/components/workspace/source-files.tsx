"use client";

import { ImportResult, Revision } from "@kinemate/schema";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { UploadIcon } from "@/components/icons/upload";
import { XIcon } from "@/components/icons/x";
import { SectionCard } from "@/components/section-card";
import { Tag } from "@/components/tag";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

/** An import on its way: the file, how much has gone (0 to 1), and how to cancel it. */
type Importing = { name: string; sent: number; cancel: AbortController };

/** The module's STEP files: the Import STEP button, the import in progress, and every revision, newest first. */
export function SourceFiles({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const path = moduleApi(workspaceId, moduleId, "revisions");
  const [revisions, setRevisions] = useState<Revision[]>();
  const [importing, setImporting] = useState<Importing>();
  const picker = useRef<HTMLInputElement>(null);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(Revision)).then(setRevisions, () => undefined);
  // Someone on another computer may import too, so read again whenever this tab comes back.
  useReadWhileShown(() => void read());

  async function importFile(file: File) {
    const cancel = new AbortController();
    setImporting({ name: file.name, sent: 0, cancel });
    try {
      const query = new URLSearchParams({ window: windowId(), name: file.name });
      const onProgress = (sent: number) => setImporting((current) => current && { ...current, sent });
      const result = await api.upload(`${path}?${query}`, ImportResult, file, { onProgress, signal: cancel.signal });
      if (result.kind === "same") toast(`Same file as ${result.revision.id}. Nothing new was saved.`);
      else toast.success(`Imported as ${result.revision.id}`);
      void read();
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
      {revisions?.length === 0 && !importing && <p className="p-4 text-sm text-muted-foreground">No STEP file yet. Each import becomes a revision here, such as rev01.</p>}
      {revisions && revisions.length > 0 && (
        <ul aria-label="Revisions" className="divide-y divide-border/50">
          {revisions.map((revision, index) => (
            <RevisionRow key={revision.id} revision={revision} latest={index === 0} />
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
        <ActionButton icon={XIcon} variant="quiet" size="sm" className="-mr-2" onClick={() => cancel.abort()} disabled={sent >= 1}>
          Cancel
        </ActionButton>
      </div>
      <div role="progressbar" aria-label={`Importing ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1 overflow-hidden bg-muted">
        <motion.div className="h-full origin-left bg-primary" initial={{ scaleX: 0 }} animate={{ scaleX: sent }} transition={{ duration: 0.2, ease: "linear" }} />
      </div>
    </div>
  );
}

const SIZE = new Intl.NumberFormat(undefined, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function RevisionRow({ revision, latest }: { revision: Revision; latest: boolean }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{revision.id}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium" title={revision.fileName}>
          {revision.fileName}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {SIZE.format(revision.bytes / 1_000_000)} · {revision.importedBy.user} · {WHEN.format(new Date(revision.importedAt))}
        </span>
      </span>
      {latest && <Tag>Latest</Tag>}
    </li>
  );
}
