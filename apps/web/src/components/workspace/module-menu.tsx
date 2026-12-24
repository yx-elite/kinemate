"use client";

import { moduleNameProblem, pinOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUpRight, Box, Copy, Pencil, Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { type Action, RowMenu } from "@/components/action-menu";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { DeleteForm } from "@/components/delete-form";
import { ApiError, api } from "@/lib/api";
import { moduleHref, modulePageHref, workspaceHref } from "@/lib/hrefs";
import { moduleFolder } from "@/lib/module-facts";
import { namesChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { copyPath, showAction, usePinAction } from "@/components/workspace-menu";

type Props = {
  workspace: { id: string; path: string };
  /** `revision` is null while it has no STEP file, so there is nothing to open in 3D. */
  module: { id: string; name: string; revision?: string | null };
  /** Classes of the "..." button, such as how it hides until you point at its row. */
  className?: string;
  /** A row or a card that also opens the menu with a right-click: see `RowMenu`. Without it, only "..." shows, as in the module's page header. */
  children?: (dots: ReactNode, open: boolean) => ReactNode;
};

/**
 * The menu of a module: from its "..." or a right-click on its row in the side panel or on the
 * Overview. Rename and Delete work from any window of yours while nobody else builds the module.
 */
export function ModuleMenu({ workspace, module, className, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const here = moduleHref(workspace.id, module.id);
  const pin = usePinAction(pinOf(workspace.id, module.id));

  const groups: Action[][] = [
    [
      { label: t("common.open"), icon: ArrowUpRight, href: here },
      ...(module.revision ? [{ label: t("workspace.openIn3d"), icon: Box, href: modulePageHref("model", workspace.id, module.id) }] : []),
      pin,
      { label: t("workspace.menu.rename"), icon: Pencil, onSelect: () => setRenaming(true) },
    ],
    [
      showAction(`${here.slice(1)}/show`),
      { label: t("workspace.copyPath"), icon: Copy, onSelect: () => copyPath(moduleFolder(workspace, module.id).path) },
    ],
    [{ label: t("workspace.menu.delete"), icon: Trash2, danger: true, onSelect: () => setDeleting(true) }],
  ];

  return (
    <>
      <RowMenu label={t("workspace.menu.more", { module: module.name })} groups={groups} className={className}>
        {children}
      </RowMenu>
      <AppDialog open={renaming} onOpenChange={setRenaming}>
        {(close) => <RenameForm workspaceId={workspace.id} module={module} close={close} />}
      </AppDialog>
      <AppDialog open={deleting} onOpenChange={setDeleting}>
        {(close) => (
          <DeleteForm
            title={t("workspace.delete.title", { module: module.name })}
            description={t("workspace.delete.about", { folder: module.id })}
            submitLabel={t("workspace.delete.action")}
            typeToConfirm={module.name}
            onDelete={async () => {
              await api.delete(here.slice(1), { window: windowId() });
              return () => {
                toast.success(t("workspace.delete.done", { module: module.name }));
                namesChanged();
                close();
                // Deleting the module you look at leads to its workspace; anywhere else the lists just update.
                if (pathname.startsWith(here)) router.push(workspaceHref(workspace.id));
                else router.refresh();
              };
            }}
          >
            {t("workspace.delete.what")}
          </DeleteForm>
        )}
      </AppDialog>
    </>
  );
}

/**
 * Renames a module. It sends the name it showed, so a rename someone made first is never
 * overwritten: the helper refuses, the page loads the new name, and Save again renames it anyway.
 */
function RenameForm({ workspaceId, module, close }: { workspaceId: string; module: { id: string; name: string }; close: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(module.name);
  const action = useAction();
  const problem = name.trim() ? moduleNameProblem(name) : null;
  const same = name.trim() === module.name;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          try {
            const renamed = await api.post(moduleHref(workspaceId, module.id).slice(1), z.object({ name: z.string() }), { seen: module.name, name, window: windowId() });
            return () => {
              toast.success(t("workspace.rename.done", { module: renamed.name }));
              namesChanged();
              close();
              router.refresh();
            };
          } catch (failure) {
            // The page shows the name someone else gave it, so the next Save goes ahead.
            if (failure instanceof ApiError && failure.code === "RENAMED_MEANWHILE") router.refresh();
            throw failure;
          }
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={t("workspace.rename.title")} description={t("workspace.rename.about", { folder: module.id })} />
        <DialogBody>
          <NameField
            label={t("workspace.rename.name")}
            value={name}
            onChange={(value) => {
              setName(value);
              action.clearError();
            }}
            problem={problem ?? action.error}
            placeholder={module.name}
          />
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={t("common.rename")} disabled={!name.trim() || same || !!problem || action.pending} />
    </form>
  );
}
