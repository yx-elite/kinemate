"use client";

import { shownName, type Version, VersionList } from "@kinemate/schema";
import { Save } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { DeleteButton } from "@/components/delete-button";
import { useVersionKeys, useVersionNote, VersionNoteForm } from "@/components/save-version";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleApi, versionsHref } from "@/lib/hrefs";
import { onVersionsChanged, versionsChanged } from "@/lib/version-signals";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordList, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/**
 * The module's saved versions, newest first, and `read`, which reads them again. Undefined until the
 * first read. `live` is the version that keeps the module just as it is now, if any. It reads again
 * by itself when a version is saved, restored or deleted anywhere on the page.
 */
export function useVersions(workspaceId: string, moduleId: string): [VersionList | undefined, () => void] {
  const [list, setList] = useState<VersionList>();
  /** How many reads started: an answer to an older read than the newest one shown is thrown away. */
  const asked = useRef(0);
  const shownRead = useRef(0);
  // A failed read keeps the list shown. The next one tries again.
  const read = () => {
    const mine = ++asked.current;
    return api.get(moduleApi(workspaceId, moduleId, "versions"), VersionList).then((found) => {
      if (mine < shownRead.current) return;
      shownRead.current = mine;
      setList(found);
    }, () => undefined);
  };
  // Someone on another computer may save too, so read again whenever this tab comes back.
  useReadWhileShown(read);
  const again = useEffectEvent(() => void read());
  useEffect(() => onVersionsChanged(again), []);
  return [list, () => void read()];
}

/**
 * The Save version button of a card that lists versions. It opens a small card that asks for a
 * note: Enter saves, with or without one. The version keys open it too. `onSaved` runs once the
 * helper answered, to read the list again.
 */
export function SaveVersionButton({ onSaved }: { onSaved: () => void }) {
  const { canEdit } = useBuilder();
  const [asking, setAsking] = useState(false);
  const note = useVersionNote({ onSend: () => setAsking(false), onAnswer: onSaved });
  useVersionKeys(() => setAsking(true));
  return (
    <Popover open={asking} onOpenChange={setAsking}>
      <PopoverTrigger render={<ActionButton icon={SaveIcon} variant="raised" size="sm" disabled={note.saving || !canEdit} />}>Save version</PopoverTrigger>
      <PopoverContent aria-label="Save version" align="end" sideOffset={8} collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] p-3">
        <VersionNoteForm note={note} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * One saved version in a list: its number, its note as the title, then who saved it and when. A
 * version without a note says so in grey. `full` adds which STEP file it was made from, where the
 * row has room for it. `now` marks the version the module is just like now. `action` is what you can do with it.
 */
export function VersionRow({ version, latest, now, full, action }: { version: Version; latest: boolean; now?: boolean; full?: boolean; action?: ReactNode }) {
  const saved = madeBy(version.savedBy, version.savedAt);
  return <RecordRow id={version.id} title={version.note ?? "No note"} faint={!version.note} detail={full ? `${saved} · Made from ${version.revision}` : saved} latest={latest} now={now} action={action} />;
}

/** What the dialog that asks before deleting a version says. */
export const deleteVersionWords = (version: Version) => ({
  title: `Delete ${version.id}?`,
  description: `Made from ${version.revision}, saved by ${shownName(version.savedBy)}.`,
  submitLabel: "Delete version",
  children: "It is gone for everyone who opens this workspace, and its number is never used again.",
});

/** Deletes a version, for the dialog that asked first. */
export const deleteVersion = (workspaceId: string, moduleId: string, version: Version) => api.delete(moduleApi(workspaceId, moduleId, `versions/${version.id}`), { window: windowId() }).finally(versionsChanged);

/**
 * The module's saved versions on its Overview, newest first, each with its note, and a delete
 * button on each. Save version opens a small card that asks for a note. The line under the list
 * leads to the Versions page, where you view a version or bring it back.
 */
export function SavedVersions({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  const [list, read] = useVersions(workspaceId, moduleId);
  const versions = list?.versions;
  return (
    <SectionCard titleId="versions-title" title="Versions" description="Each version is a fixed point you can go back to." actions={<SaveVersionButton onSaved={read} />}>
      <RecordList
        label="Saved versions"
        items={versions}
        empty={{ id: "v001", title: "No saved versions yet", detail: "Your first save becomes v001." }}
        page={{ href: versionsHref(workspaceId, moduleId), label: "View or restore" }}
        row={(version, latest) => (
          <VersionRow
            version={version}
            latest={latest}
            action={<DeleteButton label={`Delete ${version.id}`} className="-mr-1.5" {...deleteVersionWords(version)} onDelete={() => deleteVersion(workspaceId, moduleId, version)} done={`Deleted ${version.id}`} onDone={read} />}
          />
        )}
      />
    </SectionCard>
  );
}
