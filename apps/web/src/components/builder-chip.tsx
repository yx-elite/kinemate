"use client";

import { t } from "@kinemate/words";
import { ChevronDown, Eye, Save } from "lucide-react";
import { cn } from "cn";
import { useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { useVersionKeys, useVersionNote, VersionNoteForm } from "@/components/save-version";
import { StatusDot } from "@/components/status-dot";
import { UpdateButton } from "@/components/update-button";
import { useStopAsks } from "@/components/stop-building";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { itemClass, separatorClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Keys } from "@/components/keys";

export type ChipWords = "full" | "short" | "none";

/**
 * Who builds this module, in the page header. When nobody builds, it offers one direct primary
 * button. Otherwise a chip says who builds: a dot and "Building: you" for you, and an eye with
 * "Viewing", then who builds, when someone else does, so you see at once that you can't change
 * anything. It opens a small card: what is going on in a sentence, and the one thing you can do
 * about it as a button, such as Stop building. While you build in another window, one button says so and brings
 * building here. On a 3D stage it takes the default `size`, as tall
 * as the bar's other controls, and `saveVersion`: while you build, its card then lists what you can
 * do as menu rows, Save version (with its keys) and Stop building, and the version keys open it.
 * Stop building asks first when there are changes no version keeps (`useStopAsks`). In a row with little
 * room its `words` get fewer: only who it is, then the dot or the eye alone. Pointing at it says the rest.
 */
export function BuilderChip({ size = "sm", saveVersion = false, words = "full" }: { size?: "sm" | "default"; saveVersion?: boolean; words?: ChipWords }) {
  const stopAsks = useStopAsks();
  // The dialog stands beside the chip, not in it: it must stay while the chip turns into Start building.
  return (
    <>
      <Chip size={size} saveVersion={saveVersion} words={words} stopAsks={stopAsks} />
      {stopAsks.dialog}
    </>
  );
}

function Chip({ size, saveVersion, words, stopAsks }: { size: "sm" | "default"; saveVersion: boolean; words: ChipWords; stopAsks: { stop: () => void; checking: boolean } }) {
  const builder = useBuilder();
  const { view, act, canEdit } = builder;
  const busy = builder.busy || stopAsks.checking;
  const [open, setOpen] = useState(false);
  // What the card shows: the note for a version, or who builds. It stays as it was while the card closes.
  const [noting, setNoting] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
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
        <StatusDot state="empty">{words === "full" && t("builder.checking")}</StatusDot>
      </Button>
    );
  }
  const { kind, dot, title, detail, step, hidden } = view;
  if (kind === "free" && step) {
    return (
      // On a phone's stage the row has room for its words only.
      <ActionButton data-guide="build" size={size} icon={step.icon} disabled={busy} onClick={() => act(step.action)} data-says={words === "none" ? step.label : undefined} aria-label={step.label} className={cn(saveVersion && "max-md:[&>:not(span)]:hidden")}>
        {words !== "none" && step.label}
      </ActionButton>
    );
  }
  if (kind === "mine-other-window" && step) {
    // A page says it in its banner, with the same button. A stage has no banner, so its button says it too.
    if (size === "sm") return null;
    return (
      <ActionButton data-guide="build" variant="raised" size={size} icon={step.icon} disabled={busy} onClick={() => act(step.action)} data-says={words === "full" ? undefined : view.reason} aria-label={`${view.chip}. ${step.label}`}>
        {words === "full" && <span className="border-r pr-2 font-normal max-md:hidden">{view.chip}</span>}
        {words !== "none" && <span className="pl-1">{step.label}</span>}
      </ActionButton>
    );
  }
  const viewing = kind.startsWith("theirs") ? t("builder.viewing", { who: title }) : kind === "newer" ? view.chip : undefined;
  const whole = viewing ?? view.chip;
  const said = words === "full" ? whole : words === "short" ? view.short : null;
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
          <Button ref={chip} data-guide={!canEdit && step && !open ? "build" : undefined} variant="raised" size={size} className="min-w-0 shrink max-md:max-w-33" data-says={words === "full" ? undefined : whole} aria-label={[whole, step?.wait].filter(Boolean).join(" ")}>
            {viewing ? (
              <>
                <Eye aria-hidden />
                {said && <span className={cn(words === "short" && "max-w-24 truncate")}>{said}</span>}
              </>
            ) : (
              <StatusDot state={dot}>{said}</StatusDot>
            )}
            {step?.wait && words !== "none" && <Tag>{step.wait}</Tag>}
            <ChevronDown aria-hidden className="-mr-0.5" />
          </Button>
        }
      />
      {canSave && noting ? (
        <PopoverContent align="end" aria-label={t("builder.saveVersion.title")} className="flex w-72 flex-col gap-3 p-3">
          <p className="text-[13px] font-semibold">{t("builder.saveVersion.title")}</p>
          <VersionNoteForm note={note} />
        </PopoverContent>
      ) : (
        <PopoverContent align="end" aria-label={title} className="flex w-72 flex-col gap-3 p-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-[13px] font-semibold">{title}</p>
            <p className="text-[13px] leading-5 text-pretty text-muted-foreground">{detail}</p>
            {hidden && <p className="text-[13px] leading-5 text-pretty text-muted-foreground">{hidden}</p>}
          </div>
          {kind === "newer" && (
            <div className="flex">
              <UpdateButton />
            </div>
          )}
          {canSave && step && StepIcon && (
            <div className="-mx-3 -mb-3 flex flex-col">
              <div aria-hidden className={cn(separatorClass, "mx-0 mt-0")} />
              <div className="flex flex-col px-1 pb-1">
                <button type="button" className={cn(itemClass, "w-full text-left")} disabled={note.saving} onClick={() => setNoting(true)}>
                  <Save />
                  {t("builder.saveVersion.row")}
                  <Keys id="saveVersion" className="ml-auto pl-4 pointer-coarse:hidden" />
                </button>
                <button type="button" className={cn(itemClass, "w-full text-left")} disabled={busy} onClick={stop}>
                  <StepIcon size={14} />
                  {step.label}
                </button>
              </div>
            </div>
          )}
          {!canSave && step && StepIcon && (
            <Button data-guide={canEdit ? undefined : "build"} variant="raised" size="sm" className="self-start" disabled={busy || Boolean(step.wait)} onClick={stop}>
              <StepIcon />
              {step.label}
              {step.wait && <Tag>{step.wait}</Tag>}
            </Button>
          )}
        </PopoverContent>
      )}
    </Popover>
  );
}
