"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorNote } from "@/components/error-note";
import { SettingsRow } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

/** Empties the recent list. The workspace folders stay where they are. */
export function ClearRecent({ count }: { count: number }) {
  const router = useRouter();
  const action = useAction();
  return (
    <SettingsRow
      label="Recent list"
      description="Clearing the list never deletes a folder."
      action={
        <Button
          variant="quiet"
          size="sm"
          className="-my-1 -mr-2.5"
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
      <div className="flex flex-col gap-2">
        <p>{count === 0 ? "Empty" : `${count} ${count === 1 ? "workspace" : "workspaces"}`}</p>
        <ErrorNote>{action.error}</ErrorNote>
      </div>
    </SettingsRow>
  );
}
