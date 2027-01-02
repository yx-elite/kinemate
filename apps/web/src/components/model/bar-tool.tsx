"use client";

import { createContext, type ReactNode, useContext } from "react";
import { Keys } from "@/components/keys";
import { Button } from "@/components/ui/button";
import { itemClass } from "@/components/ui/dropdown-menu";
import type { ShortcutId } from "@/lib/shortcuts";
import { cn } from "cn";
import { Tool } from "./stage-tools";

const InCard = createContext(false);
/** The tools in it are rows of a card, for a bar with no room for them. */
export const ToolsInCard = ({ children }: { children: ReactNode }) => <InCard value={true}>{children}</InCard>;

/** A tool of a 3D stage's bar: a quiet icon button, or a row with its name in the card of the bar's last button. */
export function BarTool({ label, icon, shortcut, pressed, onClick }: { label: string; icon: ReactNode; shortcut?: ShortcutId; pressed?: boolean; onClick: () => void }) {
  if (useContext(InCard))
    return (
      <button type="button" aria-pressed={pressed} onClick={onClick} className={cn(itemClass, "w-full text-left")}>
        {icon}
        {label}
        {shortcut && <Keys id={shortcut} className="ml-auto pl-4 pointer-coarse:hidden" />}
      </button>
    );
  return (
    <Tool label={label} shortcut={shortcut} render={<Button variant="quiet" size="icon-sm" aria-pressed={pressed} onClick={onClick} />}>
      {icon}
    </Tool>
  );
}
