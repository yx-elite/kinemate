"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { SettingsRow } from "@/components/settings/settings-card";
import { api } from "@/lib/api";

/**
 * A setting row with a quiet action that asks first, then deletes `route` on the helper, says
 * `cleared`, and shows the page again.
 */
export function ClearRow({
  label,
  description,
  action,
  ask,
  warning,
  route,
  cleared,
  empty,
  children,
}: {
  label: string;
  description: string;
  action: string;
  /** The question the dialog asks, such as "Clear the recent list?". */
  ask: string;
  /** What clearing does, in the dialog. */
  warning: string;
  route: string;
  cleared: string;
  /** Nothing to clear, so the action is off. */
  empty: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <SettingsRow
      label={label}
      description={description}
      action={
        <DeleteButton words label={action} className="-my-1 -mr-2.5" disabled={empty} title={ask} description={description} onDelete={() => api.delete(route)} done={cleared} onDone={router.refresh}>
          {warning}
        </DeleteButton>
      }
    >
      <div className="flex flex-col items-start gap-1.5">{children}</div>
    </SettingsRow>
  );
}
