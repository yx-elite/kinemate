"use client";

import { ChevronDown } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { ActionMenu } from "@/components/action-menu";
import { useBuilder } from "@/components/builder-state";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";

/**
 * Who builds this module, in the page header. When nobody builds, it offers one direct primary
 * button; otherwise a status chip with details and actions. On a 3D stage it takes the default
 * `size`, as tall as the bar's other controls.
 */
export function BuilderChip({ size = "sm" }: { size?: "sm" | "default" }) {
  const { view, busy, act } = useBuilder();
  if (!view) {
    return (
      <Button variant="raised" size={size} disabled>
        <StatusDot state="empty">Checking who builds…</StatusDot>
      </Button>
    );
  }
  const { kind, dot, chip, title, detail, step } = view;
  if (kind === "free" && step) {
    return (
      <ActionButton size={size} icon={step.icon} disabled={busy} onClick={() => act(step.action)}>
        {step.label}
      </ActionButton>
    );
  }
  return (
    <ActionMenu
      label={chip}
      trigger={
        <Button variant="raised" size={size}>
          <StatusDot state={dot}>{chip}</StatusDot>
          {step?.wait && <Tag>{step.wait}</Tag>}
          <ChevronDown className="-mr-0.5 text-muted-foreground" />
        </Button>
      }
      header={
        <div className="flex max-w-72 flex-col gap-1 px-2 py-1.5">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-[13px] text-muted-foreground">{detail}</p>
        </div>
      }
      groups={step ? [[{ label: step.label, icon: step.icon, soon: step.wait, onSelect: () => act(step.action) }]] : []}
    />
  );
}
