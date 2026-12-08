"use client";

import { Check, Copy } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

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
  const [copied, setCopied] = useState(false);
  return (
    <span className="field inline-flex h-7 items-center gap-1 pr-0.5 pl-2.5">
      <code className="font-mono text-[12.5px] text-foreground">{command}</code>
      <Button
        variant="quiet"
        size="icon-sm"
        className="size-6"
        aria-label={copied ? "Copied" : `Copy ${command}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            // The command stays on screen to copy by hand.
          }
        }}
      >
        {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
      </Button>
    </span>
  );
}
