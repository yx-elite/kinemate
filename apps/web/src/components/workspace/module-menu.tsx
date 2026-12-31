"use client";

import { moduleNameProblem, type NewerModule, pinOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUpRight, Box, Copy, Pencil, Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { type Action, RowMenu } from "@/components/action-menu";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { RenameForm } from "@/components/rename-form";
import { useRename } from "@/hooks/use-rename";
import { api } from "@/lib/api";
import { moduleHref, modulePageHref, workspaceHref } from "@/lib/hrefs";
import { moduleFolder } from "@/lib/module-facts";
import { namesChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { copyPath, showAction, usePinAction } from "@/components/workspace-menu";

type Props = {
  workspace: { id: string; path: string };
  /** `revision` is null while it has no STEP file, so there is nothing to open in 3D. `newer`: a newer Kinemate saved it, so its name and folder stay. */
  module: { id: string; name: string; revision?: string | null; newer?: NewerModule };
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

  const off = module.newer && { soon: t("builder.newer.chip") };

  const groups: Action[][] = [
    [
      { label: t("common.open"), icon: ArrowUpRight, href: here },
      ...(module.revision ? [{ label: t("workspace.openIn3d"), icon: Box, href: modulePageHref("model", workspace.id, module.id) }] : []),
      pin,
      { label: t("workspace.menu.rename"), icon: Pencil, onSelect: () => setRenaming(true), ...off },
    ],
    [
      showAction(`${here.slice(1)}/show`),
      { label: t("workspace.copyPath"), icon: Copy, onSelect: () => copyPath(moduleFolder(workspace, module.id).path) },
    ],
    [{ label: t("workspace.menu.delete"), icon: Trash2, danger: true, onSelect: () => setDeleting(true), ...off }],
  ];

  return (
    <>
      <RowMenu label={t("workspace.menu.more", { module: module.name })} groups={groups} className={className}>
        {children}
      </RowMenu>
      <AppDialog open={renaming} onOpenChange={setRenaming}>
        {(close) => <RenameModule workspaceId={workspace.id} module={module} close={close} />}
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

/** Renames a module. Its folder keeps its name. */
function RenameModule({ workspaceId, module, close }: { workspaceId: string; module: { id: string; name: string }; close: () => void }) {
  const rename = useRename({ route: moduleHref(workspaceId, module.id).slice(1), name: module.name, more: { window: windowId() }, said: (name) => t("workspace.rename.done", { module: name }) });
  return <RenameForm title={t("workspace.rename.title")} describe={() => t("workspace.rename.about", { folder: module.id })} name={module.name} problemOf={moduleNameProblem} rename={rename} close={close} />;
}
