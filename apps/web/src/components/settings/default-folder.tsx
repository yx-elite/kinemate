"use client";

import { AppSettings } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** The folder new workspaces start in, with a button to choose another one. */
export function DefaultFolder({ folder, chosen }: { folder: string; chosen: boolean }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <code className="font-mono text-[13px] break-all">{folder}</code>
        {!chosen && <span className="text-[13px] text-muted-foreground">Kinemate picked this one. Choose your own any time.</span>}
      </div>
      <AppDialog wide trigger={<Button variant="outline">Change…</Button>}>
        {(close) => (
          <>
            <DialogHeading title="Default folder" description="New workspaces start in this folder. You can still pick another folder for each one." />
            <FolderBrowser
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
          </>
        )}
      </AppDialog>
    </div>
  );
}
