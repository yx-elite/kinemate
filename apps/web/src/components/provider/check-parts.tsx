"use client";

import { t } from "@kinemate/words";
import { CopyButton } from "@/components/copy-button";

/**
 * A small turning ring, for something that runs. It turns even when the computer asks for less motion:
 * it is the only sign that work goes on. A CSS animation, so no motion setting around it stops it.
 */
export function Spinner({ label }: { label: string }) {
  return (
    <svg aria-label={label} viewBox="0 0 16 16" className="size-3.5 shrink-0 animate-[spin_0.8s_linear_infinite] text-foreground dark:text-lime">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** A command to type in a terminal, with a button that copies it. In a narrow place its box grows with the lines. */
export function CopyCommand({ command }: { command: string }) {
  return (
    <span className="field inline-flex min-h-7 max-w-full items-center gap-1 pr-0.5 pl-2.5">
      <code className="min-w-0 py-1 text-left font-mono text-[12.5px] leading-5 text-foreground">{command}</code>
      <CopyButton text={command} label={t("provider.copyCommand", { command })} />
    </span>
  );
}
