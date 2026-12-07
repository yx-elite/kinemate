"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SettingsValue } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

/** Empties the recent list. The workspace folders stay where they are. */
export function ClearRecent({ count }: { count: number }) {
  const router = useRouter();
  const action = useAction();
  return (
    <div className="flex flex-col gap-2">
      <SettingsValue
        action={
          <Button
            variant="raised"
            disabled={count === 0 || action.pending}
            onClick={() =>
              action.run(async () => {
                await api.delete("workspaces/recent");
                return () => {
                  toast.success("Recent list cleared");
                  router.refresh();
                };
              })
            }
          >
            Clear recent list
          </Button>
        }
      >
        <p>{count === 0 ? "Empty" : `${count} ${count === 1 ? "workspace" : "workspaces"}`}</p>
        <p className="text-[13px] text-muted-foreground">Clearing the list never deletes a folder.</p>
      </SettingsValue>
      {action.error && (
        <p role="alert" className="text-[13px] text-bad">
          {action.error}
        </p>
      )}
    </div>
  );
}
