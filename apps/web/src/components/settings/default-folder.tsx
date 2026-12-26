"use client";

import { AppSettings } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { SettingsRow } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** The folder new workspaces start in, with a quiet action to choose another one. */
export function DefaultFolder({ folder, chosen }: { folder: string; chosen: boolean }) {
  const router = useRouter();
  return (
    <SettingsRow
      label={t("settings.workspaces.folder.name")}
      description={t("settings.workspaces.folder.about")}
      action={
        <AppDialog
          size="list"
          trigger={
            <Button variant="quiet" size="sm" className="-my-1 -mr-2.5">
              {t("settings.workspaces.folder.change")}
            </Button>
          }
        >
          {(close) => (
            <FolderBrowser
              title={t("settings.workspaces.folder.name")}
              description={t("settings.workspaces.folder.pickAbout")}
              mode="choose"
              start={folder}
              confirmLabel={t("settings.workspaces.folder.use")}
              onCancel={close}
              onConfirm={async (picked) => {
                await api.post("settings", AppSettings, { defaultFolder: picked });
                return () => {
                  close();
                  toast.success(t("settings.workspaces.folder.saved"));
                  router.refresh();
                };
              }}
            />
          )}
        </AppDialog>
      }
    >
      <div className="flex flex-col items-start gap-1.5">
        <code className="pane max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{folder}</code>
        {!chosen && <span className="text-xs text-muted-foreground">{t("settings.workspaces.folder.picked")}</span>}
      </div>
    </SettingsRow>
  );
}
