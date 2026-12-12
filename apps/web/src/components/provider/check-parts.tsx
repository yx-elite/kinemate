"use client";

import { motion } from "motion/react";
import { cn } from "cn";
import { CopyButton } from "@/components/copy-button";

/** A small turning ring, for something that runs. */
export function Spinner({ label, className }: { label: string; className?: string }) {
  return (
    <motion.svg aria-label={label} viewBox="0 0 16 16" className={cn("size-3.5 shrink-0 text-foreground dark:text-lime", className)} animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }}>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </motion.svg>
  );
}

/** A command to type in a terminal, with a button that copies it. */
export function CopyCommand({ command }: { command: string }) {
  return (
    <span className="field inline-flex h-7 items-center gap-1 pr-0.5 pl-2.5">
      <code className="font-mono text-[12.5px] text-foreground">{command}</code>
      <CopyButton text={command} label={`Copy ${command}`} />
    </span>
  );
}
