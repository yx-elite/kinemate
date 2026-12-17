"use client";

import { ChevronDown, Eye, Save } from "lucide-react";
import { cn } from "cn";
import { useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { useVersionKeys, useVersionNote, VersionNoteForm } from "@/components/save-version";
import { StatusDot } from "@/components/status-dot";
import { useStopAsks } from "@/components/stop-building";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { itemClass, separatorClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMac, versionKeys } from "@/lib/shortcuts";

/**
 * Who builds this module, in the page header. When nobody builds, it offers one direct primary
 * button. Otherwise a chip says who builds: a dot and "Building: you" for you, and an eye with
 * "Viewing", then who builds, when someone else does, so you see at once that you can't change
 * anything. It opens a small card: what is going on in a sentence, and the one thing you can do
 * about it as a button, such as Stop building. On a 3D stage it takes the default `size`, as tall
 * as the bar's other controls, and `saveVersion`: while you build, its card then lists what you can
 * do as menu rows, Save version (with its keys) and Stop building, and the version keys open it.
 * Stop building asks first when there are changes no version keeps (`useStopAsks`).
 */
export function BuilderChip({ size = "sm", saveVersion = false }: { size?: "sm" | "default"; saveVersion?: boolean }) {
  const stopAsks = useStopAsks();
  // The dialog stands beside the chip, not in it: it must stay while the chip turns into Start building.
  return (
    <>
      <Chip size={size} saveVersion={saveVersion} stopAsks={stopAsks} />
      {stopAsks.dialog}
    </>
  );
}

function Chip({ size, saveVersion, stopAsks }: { size: "sm" | "default"; saveVersion: boolean; stopAsks: { stop: () => void; checking: boolean } }) {
  const builder = useBuilder();
  const { view, act, canEdit } = builder;
  const busy = builder.busy || stopAsks.checking;
  const [open, setOpen] = useState(false);
  // What the card shows: the note for a version, or who builds. It stays as it was while the card closes.
  const [noting, setNoting] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const mac = useMac();
  const note = useVersionNote({ onSend: () => setOpen(false) });
  useVersionKeys(() => {
    // Not while the chip is away, as it is during a tour.
    if (!chip.current || getComputedStyle(chip.current).visibility === "hidden") return;
    setNoting(true);
    setOpen(true);
  }, saveVersion);

  if (!view) {
    return (
      <Button variant="raised" size={size} disabled>
        <StatusDot state="empty">Checking who builds…</StatusDot>
      </Button>
    );
  }
  const { kind, dot, title, detail, step } = view;
  if (kind === "free" && step) {
    return (
      <ActionButton size={size} icon={step.icon} disabled={busy} onClick={() => act(step.action)}>
        {step.label}
      </ActionButton>
    );
  }
  const viewing = kind.startsWith("theirs");
  const StepIcon = step?.icon;
  const canSave = saveVersion && canEdit;
  const stop = () => {
    setOpen(false);
    if (step?.action === "stop") stopAsks.stop();
    else if (step) act(step.action);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setNoting(false);
      }}
    >
      <PopoverTrigger
        render={
          <Button ref={chip} variant="raised" size={size} aria-label={[viewing ? `Viewing · ${title}` : view.chip, step?.wait].filter(Boolean).join(" ")}>
            {viewing ? (
              <>
                <Eye aria-hidden className="text-muted-foreground" />
                Viewing
                <span className="text-muted-foreground">· {title}</span>
              </>
            ) : (
              <StatusDot state={dot}>{view.chip}</StatusDot>
            )}
            {step?.wait && <Tag>{step.wait}</Tag>}
            <ChevronDown className="-mr-0.5 text-muted-foreground" />
          </Button>
        }
      />
      {canSave && noting ? (
        <PopoverContent align="end" aria-label="Save version" className="flex w-72 flex-col gap-3 p-3">
          <p className="text-[13px] font-semibold">Save version</p>
          <VersionNoteForm note={note} />
        </PopoverContent>
      ) : (
        <PopoverContent align="end" aria-label={title} className="flex w-72 flex-col gap-3 p-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-[13px] font-semibold">{title}</p>
            <p className="text-[13px] leading-5 text-pretty text-muted-foreground">{detail}</p>
          </div>
          {canSave && step && StepIcon && (
            <div className="-mx-3 -mb-3 flex flex-col">
              <div aria-hidden className={cn(separatorClass, "mx-0 mt-0")} />
              <div className="flex flex-col px-1 pb-1">
                <button type="button" className={cn(itemClass, "w-full text-left")} disabled={note.saving} onClick={() => setNoting(true)}>
                  <Save />
                  Save version…
                  <kbd className="ml-auto pl-4 font-sans text-xs text-muted-foreground pointer-coarse:hidden">{versionKeys(mac)}</kbd>
                </button>
                <button type="button" className={cn(itemClass, "w-full text-left")} disabled={busy} onClick={stop}>
                  <StepIcon size={14} />
                  {step.label}
                </button>
              </div>
            </div>
          )}
          {!canSave && step && StepIcon && (
            <Button variant="raised" size="sm" className="self-start pl-2" disabled={busy || Boolean(step.wait)} onClick={stop}>
              <StepIcon size={16} />
              {step.label}
              {step.wait && <Tag>{step.wait}</Tag>}
            </Button>
          )}
        </PopoverContent>
      )}
    </Popover>
  );
}
