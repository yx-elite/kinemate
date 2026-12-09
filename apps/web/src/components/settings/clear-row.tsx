"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorNote } from "@/components/error-note";
import { SettingsRow } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

/** A setting row with a quiet action that deletes `route` on the helper, says `cleared`, and shows the page again. */
export function ClearRow({
  label,
  description,
  action: actionLabel,
  route,
  cleared,
  empty,
  children,
}: {
  label: string;
  description: string;
  action: string;
  route: string;
  cleared: string;
  /** Nothing to clear, so the action is off. */
  empty: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const action = useAction();
  return (
    <SettingsRow
      label={label}
      description={description}
      action={
        <Button
          variant="quiet"
          size="sm"
          className="-my-1 -mr-2.5"
          disabled={empty || action.pending}
          onClick={() =>
            action.run(async () => {
              await api.delete(route);
              return () => {
                toast.success(cleared);
                router.refresh();
              };
            })
          }
        >
          {actionLabel}
        </Button>
      }
    >
      <div className="flex flex-col items-start gap-1.5">
        {children}
        <ErrorNote>{action.error}</ErrorNote>
      </div>
    </SettingsRow>
  );
}
