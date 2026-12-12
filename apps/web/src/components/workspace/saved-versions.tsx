"use client";

import { SaveResult, shownName, Version } from "@kinemate/schema";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { DeleteButton } from "@/components/delete-button";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordList, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/** The module's saved versions, newest first, the Save version button, and a delete button on each. */
export function SavedVersions({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const path = moduleApi(workspaceId, moduleId, "versions");
  const [versions, setVersions] = useState<Version[]>();
  const [saving, setSaving] = useState(false);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(Version)).then(setVersions, () => undefined);
  // Someone on another computer may save too, so read again whenever this tab comes back.
  useReadWhileShown(read);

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
      <RecordList
        label="Saved versions"
        items={versions}
        empty={{ id: "v001", title: "No saved versions yet", detail: "Your first save becomes v001." }}
        row={(version, latest) => (
          <RecordRow
            id={version.id}
            title={`Made from ${version.revision}`}
            detail={madeBy(version.savedBy, version.savedAt)}
            latest={latest}
            action={<DeleteVersion path={`${path}/${version.id}`} version={version} onDeleted={() => void read()} />}
          />
        )}
      />
    </SectionCard>
  );
}

/** The delete button on a version, which asks first. */
function DeleteVersion({ path, version, onDeleted }: { path: string; version: Version; onDeleted: () => void }) {
  return (
    <DeleteButton
      label={`Delete ${version.id}`}
      submitLabel="Delete version"
      className="-mr-1.5"
      title={`Delete ${version.id}?`}
      description={`Made from ${version.revision}, saved by ${shownName(version.savedBy)}.`}
      onDelete={() => api.delete(path, { window: windowId() })}
      done={`Deleted ${version.id}`}
      onDone={onDeleted}
    >
      It is gone for everyone who opens this workspace, and its number is never used again.
    </DeleteButton>
  );
}
