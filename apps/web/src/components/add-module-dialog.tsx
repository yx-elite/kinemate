"use client";

import { moduleIdFor, moduleNameProblem, ModuleSummary } from "@kinemate/schema";
import { type ReactElement, useState } from "react";
import { AppDialog, DialogHeading, FormFooter, type GoTo } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { moduleHref } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

export function AddModuleDialog({ workspaceId, trigger }: { workspaceId: string; trigger: ReactElement }) {
  return <AppDialog trigger={trigger}>{(_, goTo) => <AddModuleForm workspaceId={workspaceId} goTo={goTo} />}</AppDialog>;
}

function AddModuleForm({ workspaceId, goTo }: { workspaceId: string; goTo: GoTo }) {
  const [name, setName] = useState("");
  const action = useAction();
  const problem = name.trim() ? moduleNameProblem(name) : null;
  const folder = moduleIdFor(name);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const added = await api.post(`workspaces/${workspaceId}/modules`, ModuleSummary, { name, window: windowId() });
          return goTo(moduleHref(workspaceId, added.id));
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title="Add module" description="A module is one machine section, such as Infeed or Gripper. You build it at once, and import its STEP file on its own page." />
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
      </DialogSheet>
      <FormFooter submitLabel="Add module" disabled={!name.trim() || !!problem || action.pending} />
    </form>
  );
}
