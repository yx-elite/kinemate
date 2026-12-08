"use client";

import { AppSettings } from "@kinemate/schema";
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
      label="Default folder"
      description="Where new workspaces start."
      action={
        <AppDialog
          wide
          trigger={
            <Button variant="quiet" size="sm" className="-my-1 -mr-2.5">
              Change…
            </Button>
          }
        >
          {(close) => (
            <FolderBrowser
              title="Default folder"
              description="New workspaces start in this folder. You can still pick another folder for each one."
              mode="choose"
              start={folder}
              confirmLabel="Use this folder"
              onCancel={close}
              onConfirm={async (picked) => {
                await api.post("settings", AppSettings, { defaultFolder: picked });
                return () => {
                  close();
                  toast.success("Default folder saved");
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
        {!chosen && <span className="text-xs text-muted-foreground">Kinemate picked this one. Choose your own any time.</span>}
      </div>
    </SettingsRow>
  );
}
