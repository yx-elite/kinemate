"use client";

import { ChevronDown, Eye } from "lucide-react";
import { useId, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Who builds this module, in the page header. When nobody builds, it offers one direct primary
 * button. Otherwise a chip says who builds: a dot and "Building: you" for you, and an eye with
 * "Viewing", then who builds, when someone else does, so you see at once that you can't change
 * anything. It opens a small card: what is going on in a sentence, and the one thing you can do
 * about it as a button, such as Stop building. On a 3D stage it takes the default `size`, as tall
 * as the bar's other controls.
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
  const { kind, step } = view;
  if (kind === "free" && step) {
    return (
      <ActionButton size={size} icon={step.icon} disabled={busy} onClick={() => act(step.action)}>
        {step.label}
      </ActionButton>
    );
  }
  return <BuilderCard view={view} busy={busy} act={act} size={size} />;
}

type Builder = ReturnType<typeof useBuilder>;

/** The chip and its card, once Kinemate knows who builds. */
function BuilderCard({ view, busy, act, size }: { view: NonNullable<Builder["view"]>; busy: boolean; act: Builder["act"]; size: "sm" | "default" }) {
  const [open, setOpen] = useState(false);
  const { kind, dot, chip, title, detail, step } = view;
  const viewing = kind.startsWith("theirs");
  const StepIcon = step?.icon;
  const titleId = useId();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="raised" size={size} aria-label={[viewing ? `Viewing · ${title}` : chip, step?.wait].filter(Boolean).join(" ")}>
            {viewing ? (
              <>
                <Eye aria-hidden className="text-muted-foreground" />
                Viewing
                <span className="text-muted-foreground">· {title}</span>
              </>
            ) : (
              <StatusDot state={dot}>{chip}</StatusDot>
            )}
            {step?.wait && <Tag>{step.wait}</Tag>}
            <ChevronDown className="-mr-0.5 text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent align="end" aria-labelledby={titleId} className="flex w-72 flex-col gap-3 p-3">
        <div className="flex flex-col gap-0.5">
          <p id={titleId} className="text-[13px] font-semibold">
            {title}
          </p>
          <p className="text-[13px] leading-5 text-muted-foreground">{detail}</p>
        </div>
        {step && StepIcon && (
          <Button
            variant="raised"
            size="sm"
            className="self-start pl-2"
            disabled={busy || Boolean(step.wait)}
            onClick={() => {
              setOpen(false);
              act(step.action);
            }}
          >
            <StepIcon size={16} />
            {step.label}
            {step.wait && <Tag>{step.wait}</Tag>}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
