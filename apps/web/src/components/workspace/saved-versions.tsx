"use client";

import { type BrokenVersion, shownName, type Version, VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Save } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { DeleteButton } from "@/components/delete-button";
import { useVersionKeys, useVersionNote, VersionNoteForm } from "@/components/save-version";
import { SectionCard } from "@/components/section-card";
import { still } from "@/components/still-icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNewestAnswer } from "@/hooks/use-newest-answer";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleApi, versionsHref } from "@/lib/hrefs";
import { onVersionsChanged, versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { madeBy, RecordList, RecordRow } from "./record-row";

const SaveIcon = still(Save);

/**
 * The module's saved versions, newest first, and `read`, which reads them again. Undefined until the
 * first read. `live` is the version that keeps the module just as it is now, if any. It reads again
 * by itself when a version is saved, restored or deleted anywhere on the page, and when the builder
 * changed the module while you watch.
 */
export function useVersions(workspaceId: string, moduleId: string): [VersionList | undefined, () => void] {
  const [list, read] = useNewestAnswer(() => api.get(moduleApi(workspaceId, moduleId, "versions"), VersionList));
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
      <PopoverTrigger render={<ActionButton icon={SaveIcon} variant="raised" size="sm" disabled={note.saving || !canEdit} />}>{t("versions.save.action")}</PopoverTrigger>
      <PopoverContent aria-label={t("versions.save.action")} align="end" sideOffset={8} collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] p-3">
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
  return <RecordRow id={version.id} title={version.note ?? t("versions.noNote")} faint={!version.note} detail={full ? `${saved} · ${t("versions.madeFrom", { revision: version.revision })}` : saved} latest={latest} now={now} action={action} />;
}

/** What a list of versions shows, newest first: every version, and in its own place each one that can't be read. */
export const versionsShown = ({ versions, broken }: VersionList): (Version | BrokenVersion)[] => [...versions, ...broken].sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));

/** Whether a row of `versionsShown` is a version that can't be read. */
export const isBroken = (version: Version | BrokenVersion): version is BrokenVersion => "problem" in version;

/** A version that can't be read, in its own place, and why. It has no buttons: its folder stays, so it can be mended, or read by a newer Kinemate. */
export function BrokenVersionRow({ version }: { version: BrokenVersion }) {
  return <RecordRow id={version.id} title={t("versions.broken")} bad detail={version.problem} latest={false} />;
}

/** What the dialog that asks before deleting a version says. */
export const deleteVersionWords = (version: Version) => ({
  title: t("versions.delete.title", { version: version.id }),
  description: t("versions.delete.about", { revision: version.revision, person: shownName(version.savedBy) }),
  submitLabel: t("versions.delete.action"),
  children: t("versions.delete.what"),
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
  return (
    <SectionCard titleId="versions-title" title={t("versions.card.title")} description={t("versions.card.about")} actions={<SaveVersionButton onSaved={read} />}>
      <RecordList
        label={t("versions.saved")}
        items={list && versionsShown(list)}
        empty={{ id: "v001", title: t("versions.card.none"), detail: t("versions.card.first", { version: "v001" }) }}
        page={{ href: versionsHref(workspaceId, moduleId), label: t("versions.card.more") }}
        row={(version, latest) =>
          isBroken(version) ? (
            <BrokenVersionRow version={version} />
          ) : (
            <VersionRow
              version={version}
              latest={latest}
              action={<DeleteButton label={t("versions.delete.one", { version: version.id })} className="-mr-1.5" {...deleteVersionWords(version)} onDelete={() => deleteVersion(workspaceId, moduleId, version)} done={t("versions.delete.done", { version: version.id })} onDone={read} />}
            />
          )
        }
      />
    </SectionCard>
  );
}
