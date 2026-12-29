"use client";

import { Version } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Eye, FileDiff, Pencil, RotateCcw, Trash2 } from "lucide-react";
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
import { Tip } from "@/components/tip";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { usePhone } from "@/hooks/use-phone";
import { api } from "@/lib/api";
import { compareFilesHref, modelHref, moduleApi, viewingHref } from "@/lib/hrefs";
import { versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { BrokenVersionRow, deleteVersion, deleteVersionWords, isBroken, SaveVersionButton, useVersions, VersionRow, versionsShown } from "./saved-versions";

type Module = { workspaceId: string; moduleId: string };
/** The STEP file the module is on, and every file whose 3D model is made, so it can be compared. */
type ModuleFiles = { on: string | null; processed: string[] };

/**
 * The Versions page's cards. The first holds every saved version of the module, newest first. Anyone
 * can view one on the 3D stage. The builder also saves a new one, brings one back, changes its note
 * and deletes it. Under it the History card, which shares the one read of the list.
 */
export function VersionsAndHistory({ workspaceId, moduleId, files }: Module & { files: ModuleFiles }) {
  const { canEdit } = useBuilder();
  const [list, read] = useVersions(workspaceId, moduleId);
  const versions = list && versionsShown(list);
  return (
    <>
      <SectionCard titleId="versions-title" title={t("versions.saved")} description={t("versions.savedAbout")} actions={<SaveVersionButton onSaved={read} />}>
        {versions &&
          (versions.length === 0 ? (
            <NoVersions canEdit={canEdit} />
          ) : (
            <ul aria-label={t("versions.saved")} className="divide-y divide-border/50">
              {versions.map((version, index) =>
                isBroken(version) ? (
                  <BrokenVersionRow key={version.id} version={version} />
                ) : (
                  <VersionActions key={version.id} workspaceId={workspaceId} moduleId={moduleId} files={files} version={version} latest={index === 0} now={version.id === list.live} canEdit={canEdit} onChange={read} />
                ),
              )}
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
      <h3 className="font-heading text-lg font-semibold tracking-tight">{t("versions.none.title")}</h3>
      <p className="max-w-[46ch] text-sm text-pretty text-muted-foreground">{t(canEdit ? "versions.none.builder" : "versions.none.viewer")}</p>
    </div>
  );
}

/**
 * One version with what you can do with it. Compare, View and Restore are buttons on the row, and the rest
 * is in its "..." menu. On a phone the row has no room for buttons, so all of it is in the menu.
 * Without the builder's lock only Compare and View are left. The version the module is just like now
 * (`now`) is marked, and has no Restore: bringing it back would change nothing. Compare shows the version's
 * STEP file beside the one in use, so a version of the same file has none.
 */
function VersionActions({ workspaceId, moduleId, files, version, latest, now, canEdit, onChange }: Module & { files: ModuleFiles; version: Version; latest: boolean; now: boolean; canEdit: boolean; onChange: () => void }) {
  const router = useRouter();
  const phone = usePhone();
  const [asking, setAsking] = useState<"restore" | "note" | "delete">();
  const stop = (open: boolean) => setAsking((now) => (open ? now : undefined));
  const canRestore = canEdit && !now;
  const { on, processed } = files;
  const missing = [version.revision, on].find((id) => id !== null && !processed.includes(id));
  /** Why it can't be compared now, if so. */
  const cannot = missing ? t("model.waiting.notProcessed", { revision: missing }) : null;
  const compare = on && version.revision !== on ? { href: compareFilesHref(workspaceId, moduleId, version.revision, on), cannot } : null;
  const view = viewingHref(modelHref(workspaceId, moduleId), { version: version.id });

  const groups: Action[][] = [
    [
      ...(phone && compare && !cannot ? [{ label: t("compare.open"), icon: FileDiff, href: compare.href }] : []),
      ...(phone ? [{ label: t("versions.view"), icon: Eye, href: view }] : []),
      ...(phone && canRestore ? [{ label: t("versions.restore.menu"), icon: RotateCcw, onSelect: () => setAsking("restore") }] : []),
      ...(canEdit ? [{ label: t(version.note ? "versions.note.edit" : "versions.note.add"), icon: Pencil, onSelect: () => setAsking("note") }] : []),
    ],
    canEdit ? [{ label: t("versions.delete.menu"), icon: Trash2, danger: true, onSelect: () => setAsking("delete") }] : [],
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
            {!phone && compare && <CompareButton label={t("versions.compare.one", { version: version.id })} {...compare} />}
            {/* The same test as the menu's, so View and Restore are always in one of the two. */}
            {!phone && (
              <Link href={view} aria-label={t("versions.viewOne", { version: version.id })} className={buttonVariants({ variant: "raised", size: "sm" })}>
                <span>{t("versions.view")}</span>
              </Link>
            )}
            {!phone && canRestore && (
              <Button variant="raised" size="sm" aria-label={t("versions.restore.one", { version: version.id })} onClick={() => setAsking("restore")}>
                {t("versions.restore.action")}
              </Button>
            )}
            {groups.length > 0 && <ActionMenu label={t("versions.more", { version: version.id })} groups={groups} className="-mr-1.5" />}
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
                toast.success(t("versions.delete.done", { version: version.id }));
                onChange();
              };
            }}
          />
        )}
      </AppDialog>
    </>
  );
}

/** Leads to the version's STEP file beside the one in use. Off, it says why. */
function CompareButton({ label, href, cannot }: { label: string; href: string; cannot: string | null }) {
  if (!cannot)
    return (
      <Link href={href} aria-label={label} className={buttonVariants({ variant: "raised", size: "sm" })}>
        <span>{t("compare.open")}</span>
      </Link>
    );
  return (
    <Tip label={cannot}>
      {/* A button that is off hears no pointer, so what holds it does. */}
      <span className="flex">
        <Button variant="raised" size="sm" disabled aria-label={label} aria-description={cannot}>
          {t("compare.open")}
        </Button>
      </span>
    </Tip>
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
            toast.success(t(note ? "versions.note.saved" : "versions.note.removed", { version: version.id }));
            versionsChanged();
            onSaved();
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={t("versions.note.title", { version: version.id })} />
        <DialogBody>
          <NoteField typed={typed} onTyped={setTyped} hint={t(version.note ? "versions.note.emptyRemoves" : "versions.note.suchAs")} />
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={t("versions.note.save")} disabled={action.pending || !!problem || note === (version.note ?? "")} />
    </form>
  );
}
