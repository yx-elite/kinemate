"use client";

import { Version } from "@kinemate/schema";
import { Eye, Pencil, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { type Action, ActionMenu } from "@/components/action-menu";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { useBuilder } from "@/components/builder-state";
import { DeleteForm } from "@/components/delete-form";
import { ErrorNote } from "@/components/error-note";
import { HistoryCard } from "@/components/workspace/history-list";
import { RestoreDialog } from "@/components/restore-version";
import { NoteField, noteProblem } from "@/components/save-version";
import { SectionCard } from "@/components/section-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { usePhone } from "@/hooks/use-phone";
import { api } from "@/lib/api";
import { modelHref, moduleApi, viewingHref } from "@/lib/hrefs";
import { versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { deleteVersion, deleteVersionWords, SaveVersionButton, useVersions, VersionRow } from "./saved-versions";

type Module = { workspaceId: string; moduleId: string };

/**
 * The Versions page's cards. The first holds every saved version of the module, newest first. Anyone
 * can view one on the 3D stage. The builder also saves a new one, brings one back, changes its note
 * and deletes it. Under it the History card, which shares the one read of the list.
 */
export function VersionsAndHistory({ workspaceId, moduleId }: Module) {
  const { canEdit } = useBuilder();
  const [list, read] = useVersions(workspaceId, moduleId);
  const versions = list?.versions;
  return (
    <>
      <SectionCard titleId="versions-title" title="Saved versions" description="View a version, or bring it back. Restore saves your work first." actions={<SaveVersionButton onSaved={read} />}>
        {versions &&
          (versions.length === 0 ? (
            <NoVersions canEdit={canEdit} />
          ) : (
            <ul aria-label="Saved versions" className="divide-y divide-border/50">
              {versions.map((version, index) => (
                <VersionActions key={version.id} workspaceId={workspaceId} moduleId={moduleId} version={version} latest={index === 0} now={version.id === list.live} canEdit={canEdit} onChange={read} />
              ))}
            </ul>
          ))}
      </SectionCard>
      <HistoryCard workspaceId={workspaceId} moduleId={moduleId} versions={list} readVersions={read} />
    </>
  );
}

/** What the card shows before the first version is saved: what a version is, and how to save one. */
function NoVersions({ canEdit }: { canEdit: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-card py-14 text-center">
      <h3 className="font-heading text-lg font-semibold tracking-tight">No versions yet</h3>
      <p className="max-w-[46ch] text-sm text-pretty text-muted-foreground">
        A version keeps the machine as it is now: its STEP file, motion and look. {canEdit ? "Save one before a big change, and you can always go back." : "Start building to save the first one."}
      </p>
    </div>
  );
}

/**
 * One version with what you can do with it. View and Restore are buttons on the row, and the rest
 * is in its "..." menu. On a phone the row has no room for buttons, so all of it is in the menu.
 * Without the builder's lock only View is left. The version the module is just like now (`now`) is
 * marked, and has no Restore: bringing it back would change nothing.
 */
function VersionActions({ workspaceId, moduleId, version, latest, now, canEdit, onChange }: Module & { version: Version; latest: boolean; now: boolean; canEdit: boolean; onChange: () => void }) {
  const router = useRouter();
  const phone = usePhone();
  const [asking, setAsking] = useState<"restore" | "note" | "delete">();
  const stop = (open: boolean) => setAsking((now) => (open ? now : undefined));
  const canRestore = canEdit && !now;
  const view = viewingHref(modelHref(workspaceId, moduleId), { version: version.id });

  const groups: Action[][] = [
    [
      ...(phone ? [{ label: "View", icon: Eye, href: view }] : []),
      ...(phone && canRestore ? [{ label: "Restore…", icon: RotateCcw, onSelect: () => setAsking("restore") }] : []),
      ...(canEdit ? [{ label: version.note ? "Edit note…" : "Add note…", icon: Pencil, onSelect: () => setAsking("note") }] : []),
    ],
    canEdit ? [{ label: "Delete version…", icon: Trash2, danger: true, onSelect: () => setAsking("delete") }] : [],
  ].filter((group) => group.length > 0);

  return (
    <>
      <VersionRow
        version={version}
        latest={latest}
        now={now}
        full
        action={
          <div className="flex items-center gap-1.5">
            {/* The same test as the menu's, so View and Restore are always in one of the two. */}
            {!phone && (
              <Link href={view} aria-label={`View ${version.id}`} className={buttonVariants({ variant: "raised", size: "sm" })}>
                <span>View</span>
              </Link>
            )}
            {!phone && canRestore && (
              <Button variant="raised" size="sm" aria-label={`Restore ${version.id}`} onClick={() => setAsking("restore")}>
                Restore
              </Button>
            )}
            {groups.length > 0 && <ActionMenu label={`More actions for ${version.id}`} groups={groups} className="-mr-1.5" />}
          </div>
        }
      />
      <RestoreDialog
        version={version}
        open={asking === "restore"}
        onOpenChange={stop}
        onRestored={() => {
          onChange();
          // The side panel and the pages around show the module as it is now.
          router.refresh();
        }}
      />
      <AppDialog open={asking === "note"} onOpenChange={stop}>
        {(close) => <NoteForm path={moduleApi(workspaceId, moduleId, `versions/${version.id}`)} version={version} close={close} onSaved={onChange} />}
      </AppDialog>
      <AppDialog open={asking === "delete"} onOpenChange={stop}>
        {(close) => (
          <DeleteForm
            {...deleteVersionWords(version)}
            onDelete={async () => {
              await deleteVersion(workspaceId, moduleId, version);
              return () => {
                close();
                toast.success(`Deleted ${version.id}`);
                onChange();
              };
            }}
          />
        )}
      </AppDialog>
    </>
  );
}

/** Changes a version's note, or writes its first one. An empty box removes the note. */
function NoteForm({ path, version, close, onSaved }: { path: string; version: Version; close: () => void; onSaved: () => void }) {
  const [typed, setTyped] = useState(version.note ?? "");
  const action = useAction();
  const note = typed.trim();
  const problem = noteProblem(note);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (problem) return;
        action.run(async () => {
          await api.patch(path, Version, { window: windowId(), note: note || null });
          return () => {
            close();
            toast.success(note ? `Saved the note of ${version.id}` : `Removed the note of ${version.id}`);
            versionsChanged();
            onSaved();
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={`Note for ${version.id}`} description="One line that says what this version is." />
        <DialogBody>
          <NoteField typed={typed} onTyped={setTyped} hint={version.note ? "Leave it empty to remove the note." : "Such as what you were about to change."} />
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel="Save note" disabled={action.pending || !!problem || note === (version.note ?? "")} />
    </form>
  );
}
