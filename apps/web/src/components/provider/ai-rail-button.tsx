"use client";

import { useSyncExternalStore } from "react";
import { RailTip, railButton } from "@/components/app-shell/rail";
import { useIconHover } from "@/components/animated-icon";
import { DOTS } from "@/components/status-dot";
import { ClaudeIcon } from "@/components/icons/claude";
import { SparklesIcon } from "@/components/icons/sparkles";
import { cn } from "cn";
import { AiStatusMenu, statusDot, statusLine, useProviderStatus } from "./ai-status";

const PHONE_QUERY = "(max-width: 767px)";

function subscribePhone(onChange: () => void) {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const isPhone = () => window.matchMedia(PHONE_QUERY).matches;

/** The AI button in the rail, with a small status dot. It shows the Claude mark once the AI is ready. It opens the AI menu. */
export function AiRailButton() {
  const { status } = useProviderStatus();
  const { ref, hover } = useIconHover();
  const compact = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const dot = statusDot(status);
  const label = `AI: ${statusLine(status)}`;
  return (
    <RailTip label={label}>
      <AiStatusMenu
        side={compact ? "bottom" : "right"}
        align="end"
        trigger={
          <button type="button" aria-label={label} className={cn(railButton, "relative")} {...hover}>
            {dot === "ok" ? <ClaudeIcon ref={ref} size={17} /> : <SparklesIcon ref={ref} size={17} />}
            {(dot === "ok" || dot === "bad") && <span aria-hidden className={cn("absolute top-[7px] right-[7px] box-content size-[7px] rounded-full border-2 border-app", DOTS[dot])} />}
          </button>
        }
      />
    </RailTip>
  );
}
