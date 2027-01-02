"use client";

import type { MakeStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ChevronDown } from "lucide-react";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GIVES, useRows } from "./stage-rows";

const ORDER = ["concept", "layout", "details"] as const;

/** The three steps of a machine, and which one you look at. A step that isn't there yet says what has to come first. In a row with little room they are one button with a menu. */
export function StepsRow({ now, shown, onShow }: { now: MakeStep; shown: MakeStep; onShow: (step: MakeStep) => void }) {
  const choices = ORDER.map((value, k) => ({ value, label: t(`make.steps.${value}`), off: k > ORDER.indexOf(now) && value !== "concept" ? t(`make.steps.later.${value}`) : undefined }));
  if (useRows().level < GIVES.steps) return <Segmented floats label={t("make.steps.label")} value={shown} onChange={onShow} choices={choices} />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="raised" aria-label={`${t("make.steps.label")}: ${t(`make.steps.${shown}`)}`}>
            {t(`make.steps.${shown}`)}
            <ChevronDown aria-hidden className="-mr-0.5" />
          </Button>
        }
      />
      <DropdownMenuContent className="w-auto min-w-40">
        <DropdownMenuRadioGroup value={shown} onValueChange={(next) => onShow(next as MakeStep)}>
          {choices.map(({ value, label, off }) => (
            <DropdownMenuCheckItem key={value} value={value} disabled={off !== undefined} detail={off ?? ""}>
              {label}
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Goes back to an earlier step, and says first what that throws away. */
export function BackButton({ to, goes, disabled, onBack }: { to: "concept" | "layout"; goes: string; disabled: boolean; onBack: () => Promise<unknown> }) {
  return (
    <AppDialog
      trigger={
        <Button variant="raised" disabled={disabled}>
          {t(`make.steps.change.${to}`)}
        </Button>
      }
    >
      {(close) => (
        <DeleteForm
          title={t(`make.steps.backTitle.${to}`)}
          submitLabel={t("make.steps.back")}
          focusCancel
          onDelete={async () => {
            await onBack();
            return close;
          }}
        >
          {goes}
        </DeleteForm>
      )}
    </AppDialog>
  );
}
