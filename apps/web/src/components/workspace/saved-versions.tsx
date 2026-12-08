"use client";

import { SaveResult, Version } from "@kinemate/schema";
import { Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/** The module's saved versions, newest first, the Save version button, and a delete button on each. */
export function SavedVersions({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const path = moduleApi(workspaceId, moduleId, "versions");
  const [versions, setVersions] = useState<Version[]>();
  const [saving, setSaving] = useState(false);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(Version)).then(setVersions, () => undefined);
  // Someone on another computer may save too, so read again whenever this tab comes back.
  useReadWhileShown(() => void read());

  async function save() {
    setSaving(true);
    try {
      const result = await api.post(path, SaveResult, { window: windowId() });
      if (result.kind === "same") toast(`Nothing changed since ${result.version.id}. Nothing was saved.`);
      else toast.success(`Saved as ${result.version.id}`);
      void read();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Kinemate couldn't save the version.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard
      titleId="versions-title"
      title="Versions"
      description="Each version is a fixed point you can go back to."
      actions={
        <ActionButton icon={SaveIcon} variant="raised" size="sm" disabled={saving} onClick={() => void save()}>
          Save version
        </ActionButton>
      }
    >
      {versions?.length === 0 && <p className="p-4 text-sm text-muted-foreground">No saved versions yet. Each save gets the next number, such as v001.</p>}
      {versions && versions.length > 0 && (
        <ul aria-label="Saved versions" className="divide-y divide-border/50">
          {versions.map((version, index) => (
            <RecordRow
              key={version.id}
              id={version.id}
              title={`Made from ${version.revision}`}
              detail={madeBy(version.savedBy.user, version.savedAt)}
              latest={index === 0}
              action={<DeleteVersion path={`${path}/${version.id}`} version={version} onDeleted={() => void read()} />}
            />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** The delete button on a version, and the dialog that asks before deleting. */
function DeleteVersion({ path, version, onDeleted }: { path: string; version: Version; onDeleted: () => void }) {
  return (
    <AppDialog
      trigger={
        <Button variant="quiet" size="icon-sm" aria-label={`Delete ${version.id}`} className="-mr-1.5 hover:text-bad aria-expanded:text-bad">
          <Trash2 />
        </Button>
      }
    >
      {(close) => (
        <ConfirmDelete
          path={path}
          version={version}
          done={() => {
            close();
            onDeleted();
          }}
        />
      )}
    </AppDialog>
  );
}

function ConfirmDelete({ path, version, done }: { path: string; version: Version; done: () => void }) {
  const action = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          await api.delete(path, { window: windowId() });
          return () => {
            toast.success(`Deleted ${version.id}`);
            done();
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={`Delete ${version.id}?`} description={`Made from ${version.revision}, saved by ${version.savedBy.user}.`} />
        <DialogBody>
          <p className="text-sm">It is gone for everyone who opens this workspace, and its number is never used again.</p>
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel="Delete version" disabled={action.pending} destructive />
    </form>
  );
}
