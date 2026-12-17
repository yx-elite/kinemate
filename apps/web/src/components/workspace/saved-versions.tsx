"use client";

import { shownName, Version } from "@kinemate/schema";
import { Save } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { DeleteButton } from "@/components/delete-button";
import { useVersionKeys, useVersionNote, VersionNoteForm } from "@/components/save-version";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordList, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/**
 * The module's saved versions, newest first, each with its note, and a delete button on each. Save
 * version opens a small card that asks for a note: Enter saves, with or without one. The version
 * keys open it too.
 */
export function SavedVersions({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const path = moduleApi(workspaceId, moduleId, "versions");
  const [versions, setVersions] = useState<Version[]>();
  const [asking, setAsking] = useState(false);

  // A failed read keeps the list shown. The next one tries again.
  const read = () => api.get(path, z.array(Version)).then(setVersions, () => undefined);
  // Someone on another computer may save too, so read again whenever this tab comes back.
  useReadWhileShown(read);
  const note = useVersionNote({ onSend: () => setAsking(false), onAnswer: () => void read() });
  useVersionKeys(() => setAsking(true));

  return (
    <SectionCard
      titleId="versions-title"
      title="Versions"
      description="Each version is a fixed point you can go back to."
      actions={
        <Popover open={asking} onOpenChange={setAsking}>
          <PopoverTrigger render={<ActionButton icon={SaveIcon} variant="raised" size="sm" disabled={note.saving} />}>Save version</PopoverTrigger>
          <PopoverContent aria-label="Save version" align="end" sideOffset={8} collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] p-3">
            <VersionNoteForm note={note} />
          </PopoverContent>
        </Popover>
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
            below={
              version.note && (
                <p className="truncate text-[13px]" title={version.note}>
                  {version.note}
                </p>
              )
            }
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
