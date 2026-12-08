"use client";

import { Version } from "@kinemate/schema";
import { Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/** The module's saved versions, newest first, and the Save version button. */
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
      const version = await api.post(path, Version, { window: windowId() });
      toast.success(`Saved as ${version.id}`);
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
            <RecordRow key={version.id} id={version.id} title={`Made from ${version.revision}`} detail={madeBy(version.savedBy.user, version.savedAt)} latest={index === 0} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
