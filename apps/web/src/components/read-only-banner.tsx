"use client";

import { sentences, t } from "@kinemate/words";
import { Eye } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { type LockStep, useBuilder } from "@/components/builder-state";
import { Reveal } from "@/components/reveal";
import { UpdateButton } from "@/components/update-button";

/** The thin strip over a module when another person or session holds the lock. Hidden when free (the header offers Start building directly). */
export function ReadOnlyBanner() {
  const { view, canEdit } = useBuilder();
  const show = Boolean(view && !canEdit && view.kind !== "free");
  return (
    <Reveal show={show}>
      {/* On a phone the button goes under the text, across the whole strip. */}
      <div role="status" className="track mb-stack flex items-center gap-[3px] max-sm:flex-col max-sm:items-stretch">
        <p className="flex flex-1 items-center gap-2.5 px-2.5 py-1.5 text-[13px]">
          <Eye aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span>
            {view?.kind !== "mine-other-window" && <span className="font-medium">{t("builder.banner.look")}</span>}{" "}
            <span className="text-muted-foreground">{sentences([view?.reason ?? t("builder.banner.checking"), view?.hidden])}</span>
          </span>
        </p>
        {view?.step && <StepButton step={view.step} />}
        {view?.kind === "newer" && <UpdateButton />}
      </div>
    </Reveal>
  );
}

function StepButton({ step: { action, label, icon, wait, waiting } }: { step: LockStep }) {
  const { busy, act } = useBuilder();
  return (
    <ActionButton icon={icon} variant="raised" size="sm" disabled={busy || !!wait} onClick={() => act(action)}>
      {waiting ?? label}
    </ActionButton>
  );
}
