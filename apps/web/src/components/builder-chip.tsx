"use client";

import { ChevronDown } from "lucide-react";
import { ActionMenu } from "@/components/action-menu";
import { describeLock, useBuilder } from "@/components/builder-state";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";

/** Who builds this module, in the page header. Its menu says more, and holds the one thing you can do now. */
export function BuilderChip() {
  const { state, secondsLeft, act } = useBuilder();
  if (!state) {
    return (
      <Button variant="raised" size="sm" disabled>
        <StatusDot state="empty">Checking who builds…</StatusDot>
      </Button>
    );
  }
  const { dot, chip, title, detail, step } = describeLock(state, secondsLeft);
  return (
    <ActionMenu
      label={chip}
      trigger={
        <Button variant="raised" size="sm">
          <StatusDot state={dot}>{chip}</StatusDot>
          {step?.wait && <Tag>{step.wait}</Tag>}
          <ChevronDown className="-mr-0.5 text-muted-foreground" />
        </Button>
      }
      header={
        <div className="flex max-w-72 flex-col gap-1 px-2.5 py-2">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-[13px] text-muted-foreground">{detail}</p>
        </div>
      }
      groups={step ? [[{ label: step.label, icon: step.icon, soon: step.wait, onSelect: () => act(step.action) }]] : []}
    />
  );
}
