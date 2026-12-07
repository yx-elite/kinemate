"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

/** Empties the recent list. The workspace folders stay where they are. */
export function ClearRecent({ count }: { count: number }) {
  const router = useRouter();
  const action = useAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <p>{count === 0 ? "Empty" : `${count} ${count === 1 ? "workspace" : "workspaces"}`}</p>
          <p className="text-[13px] text-muted-foreground">Clearing the list never deletes a folder.</p>
        </div>
        <Button
          variant="outline"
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
      </div>
      {action.error && (
        <p role="alert" className="text-[13px] text-bad">
          {action.error}
        </p>
      )}
    </div>
  );
}
