"use client";

import { t } from "@kinemate/words";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "cn";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";

/** Copies `text` when you call `copy`. `copied` is true for a moment after, so a button can show it worked. */
export function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {});
  return [copied, copy] as const;
}

/**
 * A quiet button that copies `text`. Its check shows for a moment, so you see it worked. When the
 * copy fails, the words stay on screen to copy by hand. `label` names it, and with `tip` it also
 * shows as a tooltip.
 */
export function CopyButton({ text, label = t("common.copy"), tip = false, className }: { text: string; label?: string; tip?: boolean; className?: string }) {
  const [copied, copy] = useCopy(text);
  const name = copied ? t("common.copied") : label;
  const button = <Button variant="quiet" size="icon-sm" className={cn("size-6 [&_svg]:size-3.5!", className)} {...(!tip && { "aria-label": name })} onClick={copy} />;
  const icon = copied ? <Check className="text-ok" /> : <Copy />;
  return tip ? (
    <Tool label={name} render={button}>
      {icon}
    </Tool>
  ) : (
    <Button {...button.props}>{icon}</Button>
  );
}
