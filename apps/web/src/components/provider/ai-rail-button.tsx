"use client";

import { RailTip, railButton } from "@/components/app-shell/rail";
import { useIconHover } from "@/components/animated-icon";
import { DOTS } from "@/components/status-dot";
import { ProviderIcon } from "@/components/icons/provider";
import { SparklesIcon } from "@/components/icons/sparkles";
import { cn } from "cn";
import { usePhone } from "@/hooks/use-phone";
import { AiStatusMenu, chosenKind, statusDot, statusLine, useProviderStatus } from "./ai-status";

/** The AI button in the rail, with a small status dot. It shows the mark of the AI you chose, in one colour like the rail's other icons, and sparkles while none is set up. It opens the AI menu. */
export function AiRailButton() {
  const { status } = useProviderStatus();
  const { ref, hover } = useIconHover();
  const compact = usePhone();
  const chosen = chosenKind(status);
  const dot = statusDot(status);
  const label = `AI: ${statusLine(status)}`;
  return (
    <RailTip label={label}>
      <AiStatusMenu
        side={compact ? "bottom" : "right"}
        align="end"
        trigger={
          <button type="button" aria-label={label} className={cn(railButton, "relative")} {...hover}>
            {chosen ? <ProviderIcon ref={ref} kind={chosen} size={17} mono /> : <SparklesIcon ref={ref} size={17} />}
            {(dot === "ok" || dot === "bad") && <span aria-hidden className={cn("absolute top-[7px] right-[7px] box-content size-[7px] rounded-full border-2 border-app", DOTS[dot])} />}
          </button>
        }
      />
    </RailTip>
  );
}
