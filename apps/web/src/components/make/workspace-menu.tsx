"use client";

import type { BuildPlace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Folder, FolderOpen, FolderPlus } from "lucide-react";
import { BoxMenu, Ways } from "@/components/motion/agent-choice";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

type Place = Pick<BuildPlace, "id" | "name">;

export type WorkspaceDialogName = "new" | "open" | null;

/** Where the design goes: one of the workspaces you can build in, a new one or another folder. Nothing is made before you send. `at` is null while there is no workspace. */
export function WorkspaceMenu({ places, at, dialog, onDialog, onPlace }: { places: readonly BuildPlace[]; at: Place | null; dialog: WorkspaceDialogName; onDialog: (dialog: WorkspaceDialogName) => void; onPlace: (place: Place) => void }) {
  const window = { open: true, onOpenChange: (open: boolean) => !open && onDialog(null), onDone: onPlace };
  return (
    <>
      <BoxMenu icon={Folder} shown={at?.name ?? t("make.start.workspace")} label={at ? t("make.start.workspaceNow", { name: at.name }) : t("make.start.workspace")} className="min-w-0 shrink" menuClassName="w-80 max-w-[calc(100vw-2rem)]">
        {places.length > 0 && (
          <>
            <Ways title={t("make.start.workspace")} value={at?.id ?? ""} ways={places.map(({ id, name, folder }) => ({ value: id, label: name, about: folder }))} onChoose={(id) => onPlace(places.find((place) => place.id === id)!)} />
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={() => onDialog("new")}>
          <FolderPlus />
          {t("home.newWorkspace")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onDialog("open")}>
          <FolderOpen />
          {t("home.openFolder")}
        </DropdownMenuItem>
      </BoxMenu>
      {dialog === "new" && <NewWorkspaceDialog {...window} />}
      {dialog === "open" && <OpenFolderDialog {...window} />}
    </>
  );
}

/** The same where the module stands already: its workspace can't change any more. */
export const WorkspaceName = ({ name }: { name: string }) => (
  <span data-says={name} className="flex h-7 min-w-0 items-center gap-1.5 px-1.5 text-[13px] text-muted-foreground">
    <Folder aria-hidden size={14} className="shrink-0" />
    <span className="truncate">{name}</span>
  </span>
);
