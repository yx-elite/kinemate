"use client";

import type { RewindLook } from "@kinemate/schema";
import { sentences, t } from "@kinemate/words";
import { cn } from "cn";
import { MessagesSquare, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Tool as Tip } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, noteClass } from "@/components/ui/dropdown-menu";

/** What the chat needs to rewind to a message: what it would do, read as the menu opens, and to do it. */
export type RewindTo = { look: (turn: number) => Promise<RewindLook>; go: (turn: number, keepsChat: boolean) => void };

/** Says why a rewind, or its Undo, didn't happen. */
export const sayNotRewound = (failed: unknown) => toast.error(failed instanceof Error ? failed.message : t("chat.rewind.cant"));

/** What stands under the two choices: what else goes, and that nothing is lost, or why there is no way back. */
function about(look: RewindLook): string {
  if (look.otherFile) return t("chat.rewind.otherFile");
  return sentences([look.edits > 0 && t("chat.rewind.edits", { count: look.edits }), t("chat.rewind.saved")]);
}

/**
 * **Rewind to here** under a message you sent `at`, with its small menu: the machine and the chat go back to just before
 * it, or only the machine. The menu opens once the helper said what would go back, so it never changes under the pointer.
 * With no `rewind`, Kinemate kept nothing of the machine at this message, and the button is off and says so.
 */
export function RewindButton({ turn, at, rewind, className }: { turn: number; at: string; rewind?: RewindTo; className?: string }) {
  const [open, setOpen] = useState(false);
  const [look, setLook] = useState<RewindLook>();
  if (!rewind)
    return (
      <Tip label={t("chat.yours.noRewind")} render={<Button variant="quiet" size="icon-sm" className={cn(className, "bg-transparent! text-muted-foreground! opacity-35")} disabled focusableWhenDisabled />}>
        <RotateCcw />
      </Tip>
    );
  const change = (opens: boolean) => {
    if (!opens) return setOpen(false);
    rewind.look(turn).then((found) => {
      setLook(found);
      setOpen(true);
    }, sayNotRewound);
  };
  const off = look === undefined || look.otherFile;
  return (
    <DropdownMenu open={open} onOpenChange={change}>
      <Tip label={t("chat.yours.rewind")} render={<DropdownMenuTrigger render={<Button variant="quiet" size="icon-sm" className={className} />} />}>
        <RotateCcw />
      </Tip>
      <DropdownMenuContent align="end" className="w-67">
        <p className={noteClass}>{t("chat.rewind.to", { time: at })}</p>
        <DropdownMenuItem disabled={off} onClick={() => rewind.go(turn, false)}>
          <RotateCcw />
          {t("chat.rewind.everything")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={off || !look.changed} onClick={() => rewind.go(turn, true)}>
          <MessagesSquare />
          {t("chat.rewind.keepChat")}
        </DropdownMenuItem>
        {look && <p className="mx-2 mt-1 mb-1 border-t pt-1.5 text-xs leading-normal text-muted-foreground">{about(look)}</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
