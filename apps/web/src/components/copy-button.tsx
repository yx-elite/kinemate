"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "cn";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";

/**
 * A quiet button that copies `text`. Its check shows for a moment, so you see it worked. When the
 * copy fails, the words stay on screen to copy by hand. `label` names it, and with `tip` it also
 * shows as a tooltip.
 */
export function CopyButton({ text, label = "Copy", tip = false, className }: { text: string; label?: string; tip?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const name = copied ? "Copied" : label;
  const button = <Button variant="quiet" size="icon-sm" className={cn("size-6 [&_svg]:size-3.5!", className)} {...(!tip && { "aria-label": name })} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})} />;
  const icon = copied ? <Check className="text-ok" /> : <Copy />;
  return tip ? (
    <Tool label={name} render={button}>
      {icon}
    </Tool>
  ) : (
    <Button {...button.props}>{icon}</Button>
  );
}
