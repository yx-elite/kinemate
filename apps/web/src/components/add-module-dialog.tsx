"use client";

import { moduleIdFor, moduleNameProblem, ModuleSummary } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { type ReactElement, useState } from "react";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { DialogBody } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { moduleHref } from "@/lib/hrefs";

export function AddModuleDialog({ workspaceId, trigger }: { workspaceId: string; trigger: ReactElement }) {
  return <AppDialog trigger={trigger}>{(close) => <AddModuleForm workspaceId={workspaceId} close={close} />}</AppDialog>;
}

function AddModuleForm({ workspaceId, close }: { workspaceId: string; close: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const action = useAction();
  const problem = name.trim() ? moduleNameProblem(name) : null;
  const folder = moduleIdFor(name);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const added = await api.post(`workspaces/${workspaceId}/modules`, ModuleSummary, { name });
          return () => {
            close();
            router.push(moduleHref(workspaceId, added.id));
          };
        });
      }}
    >
      <DialogHeading title="Add module" description="A module is one machine section, such as Infeed or Gripper. You import its STEP file on its own page." />
      <DialogBody>
        <NameField
          label="Name"
          value={name}
          onChange={(value) => {
            setName(value);
            action.clearError();
          }}
          problem={problem ?? action.error}
          placeholder="For example: Infeed"
          hint={
            folder && (
              <>
                Its folder: <span className="font-mono">modules/{folder}</span>
              </>
            )
          }
        />
      </DialogBody>
      <FormFooter submitLabel="Add module" disabled={!name.trim() || !!problem || action.pending} />
    </form>
  );
}
